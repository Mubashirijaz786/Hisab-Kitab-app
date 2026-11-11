import { supabase, isLiveSupabaseConfigured } from './supabase';
import { mockStore, WORKSPACE_ID, ALI_ID } from './mockDataStore';
import { authService, SAVED_FAMILY_MEMBERS_KEY, SAVED_FAMILY_TRANSACTIONS_KEY } from './authService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { 
  UserProfile, 
  FamilyWorkspace, 
  FamilyRelationship, 
  FamilyMemberSummary, 
  FamilyRelationshipLedgerSummary, 
  FamilyAdminDashboardSummary,
  Transaction,
  FamilyAuditLog
} from '../types';
import { generateUUID } from '../utils/helpers';

export const SAVED_FAMILY_RELATIONSHIPS_KEY = '@hisab_kitab_saved_family_relationships_v6';
export const DELETED_FAMILY_MEMBER_IDS_KEY = '@hisab_kitab_deleted_member_ids_v6';

export const getDeletedMemberIds = async (): Promise<Set<string>> => {
  try {
    const raw = await AsyncStorage.getItem(DELETED_FAMILY_MEMBER_IDS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      return new Set(Array.isArray(arr) ? arr : []);
    }
  } catch {}
  return new Set();
};

export const addDeletedMemberId = async (memberId: string): Promise<void> => {
  try {
    const set = await getDeletedMemberIds();
    set.add(memberId);
    await AsyncStorage.setItem(DELETED_FAMILY_MEMBER_IDS_KEY, JSON.stringify(Array.from(set)));
  } catch {}
};

export const removeDeletedMemberId = async (memberId: string): Promise<void> => {
  try {
    const set = await getDeletedMemberIds();
    if (set.has(memberId)) {
      set.delete(memberId);
      await AsyncStorage.setItem(DELETED_FAMILY_MEMBER_IDS_KEY, JSON.stringify(Array.from(set)));
    }
  } catch {}
};

/**
 * Universal Resilient Family Transactions Fetcher
 */
const getFamilyAllTransactions = async (): Promise<Transaction[]> => {
  await mockStore.initialize();
  const state = mockStore.getState();

  let customSavedTxs: Transaction[] = [];
  try {
    const raw = await AsyncStorage.getItem(SAVED_FAMILY_TRANSACTIONS_KEY);
    if (raw) customSavedTxs = JSON.parse(raw);
  } catch {}

  let remoteTxs: Transaction[] = [];
  if (isLiveSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('transactions')
        .select('*')
        .order('date', { ascending: false });
      if (!error && data) remoteTxs = data as Transaction[];
    } catch {}
  }

  const txMap = new Map<string, Transaction>();
  remoteTxs.forEach(t => txMap.set(t.id, t));
  (state.transactions || []).forEach(t => {
    if (!txMap.has(t.id)) {
      txMap.set(t.id, t);
    } else {
      const existing = txMap.get(t.id)!;
      if (t.is_voided || t.status === 'cancelled') {
        txMap.set(t.id, { ...existing, is_voided: true, status: 'cancelled' });
      }
    }
  });
  customSavedTxs.forEach(t => {
    if (!txMap.has(t.id)) {
      txMap.set(t.id, t);
    } else {
      const existing = txMap.get(t.id)!;
      txMap.set(t.id, {
        ...existing,
        ...t,
        is_voided: existing.is_voided || t.is_voided || t.status === 'cancelled' || existing.status === 'cancelled',
      });
    }
  });

  const allProfiles = await familyService.getFamilyMembers();
  const pMap = new Map(allProfiles.map(p => [p.id, p]));

  const merged = Array.from(txMap.values()).map(t => {
    const isRepay = t.transaction_type === 'REPAYMENT' || t.type === 'SETTLEMENT';
    const lenderId = t.lender_id || (isRepay ? t.receiver_id : t.payer_id);
    const borrowerId = t.borrower_id || (isRepay ? t.payer_id : t.receiver_id);
    const lender = lenderId ? pMap.get(lenderId) : t.lender;
    const borrower = borrowerId ? pMap.get(borrowerId) : t.borrower;
    const payer = t.payer_id ? pMap.get(t.payer_id) : t.payer;
    const receiver = t.receiver_id ? pMap.get(t.receiver_id) : t.receiver;

    return {
      ...t,
      transaction_type: (isRepay ? 'REPAYMENT' : 'LOAN') as any,
      lender_id: lenderId,
      borrower_id: borrowerId,
      lender,
      borrower,
      payer,
      receiver,
      is_voided: t.is_voided === true || t.status === 'cancelled',
    };
  });

  return merged.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
};

export const familyService = {
  /**
   * Get Current Family Workspace
   */
  getWorkspace: async (): Promise<FamilyWorkspace | null> => {
    if (isLiveSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('family_workspaces')
          .select('*')
          .limit(1)
          .maybeSingle();

        if (error || !data) return null;
        return data as FamilyWorkspace;
      } catch {
        return null;
      }
    }

    const state = mockStore.getState();
    return state.workspace;
  },

  /**
   * Get all family members in current workspace
   */
  getFamilyMembers: async (): Promise<UserProfile[]> => {
    await mockStore.initialize();
    const state = mockStore.getState();

    // 1. Fetch from custom persistent members in AsyncStorage
    let customSavedMembers: UserProfile[] = [];
    try {
      const raw = await AsyncStorage.getItem(SAVED_FAMILY_MEMBERS_KEY);
      if (raw) {
        customSavedMembers = JSON.parse(raw);
      }
    } catch {}

    // 2. Fetch from Supabase profiles (if live)
    let remoteProfiles: UserProfile[] = [];
    if (isLiveSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .order('full_name', { ascending: true });

        if (!error && data && data.length > 0) {
          const legacyDummyUsernames = ['mub123', 'asd123', 'qwe', 'mudassrj1', 'mb123'];
          remoteProfiles = data
            .filter(p => !legacyDummyUsernames.includes(p.username?.toLowerCase()))
            .map(p => ({
              ...p,
              role: (p.email?.toLowerCase() === 'admin@gmail.com' || p.email?.toLowerCase() === 'admin@family.com' || p.username?.toLowerCase() === 'admin' || p.id === ALI_ID)
                ? 'super_admin'
                : 'family_member',
              is_active: true,
              workspace_id: WORKSPACE_ID,
            }));
        }
      } catch {
        // Fallback to local store
      }
    }

    // 3. Merge ALL sources: remote + local mockStore + savedCustomMembers
    // Filter against deletedIds blacklist so deleted members are 100% permanently removed
    const deletedIds = await getDeletedMemberIds();

    remoteProfiles = remoteProfiles.filter(p => !deletedIds.has(p.id));
    const filteredStateProfiles = state.profiles.filter(p => !deletedIds.has(p.id));
    const filteredCustomSaved = customSavedMembers.filter(p => !deletedIds.has(p.id));

    const profileMap = new Map<string, UserProfile>();

    remoteProfiles.forEach(p => profileMap.set(p.id, p));
    filteredStateProfiles.forEach(p => {
      if (!profileMap.has(p.id)) {
        profileMap.set(p.id, p);
      }
    });
    filteredCustomSaved.forEach(p => {
      profileMap.set(p.id, p);
    });

    const allMembers = Array.from(profileMap.values());
    if (allMembers.length === 0) {
      allMembers.push({
        id: ALI_ID,
        full_name: 'Admin',
        username: 'admin',
        email: 'admin@gmail.com',
        phone: null,
        avatar_url: null,
        currency: 'PKR',
        status: 'active',
        role: 'super_admin',
        workspace_id: WORKSPACE_ID,
        is_active: true,
        created_at: new Date().toISOString(),
      });
    }

    return allMembers.sort((a, b) => {
      if (a.role === 'super_admin' && b.role !== 'super_admin') return -1;
      if (b.role === 'super_admin' && a.role !== 'super_admin') return 1;
      const nameA = a.full_name || a.username || '';
      const nameB = b.full_name || b.username || '';
      return nameA.localeCompare(nameB);
    });
  },

  /**
   * Create a new Family Member (Only Super Admin)
   */
  createFamilyMember: async (params: {
    fullName: string;
    username: string;
    email?: string;
    phone?: string;
    avatarUrl?: string;
    temporaryPassword?: string;
  }): Promise<{ member: UserProfile | null; error: string | null }> => {
    return authService.createFamilyMemberAccount({
      fullName: params.fullName,
      username: params.username,
      email: params.email,
      phone: params.phone,
      initialPassword: params.temporaryPassword || 'password123',
    });
  },

  /**
   * Update Member Profile
   */
  updateFamilyMember: async (
    memberId: string,
    updates: {
      fullName?: string;
      phone?: string;
      avatarUrl?: string;
      bio?: string;
    }
  ): Promise<{ member: UserProfile | null; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser || (currentUser.role !== 'super_admin' && currentUser.id !== memberId)) {
      return { member: null, error: 'Unauthorized to update this profile.' };
    }

    if (isLiveSupabaseConfigured) {
      try {
        const payload: any = { updated_at: new Date().toISOString() };
        if (updates.fullName !== undefined) payload.full_name = updates.fullName.trim();
        if (updates.phone !== undefined) payload.phone = updates.phone ? updates.phone.trim() : null;
        if (updates.avatarUrl !== undefined) payload.avatar_url = updates.avatarUrl || null;
        if (updates.bio !== undefined) payload.bio = updates.bio || null;

        const { data, error } = await supabase
          .from('profiles')
          .update(payload)
          .eq('id', memberId)
          .select()
          .single();

        if (error) return { member: null, error: error.message };
        return { member: data as UserProfile, error: null };
      } catch (err: any) {
        return { member: null, error: err.message };
      }
    }

    const state = mockStore.getState();
    const existing = state.profiles.find(p => p.id === memberId);
    if (!existing) return { member: null, error: 'Member not found.' };

    const updated: UserProfile = {
      ...existing,
      ...(updates.fullName !== undefined ? { full_name: updates.fullName.trim() } : {}),
      ...(updates.phone !== undefined ? { phone: updates.phone ? updates.phone.trim() : null } : {}),
      ...(updates.avatarUrl !== undefined ? { avatar_url: updates.avatarUrl || null } : {}),
      ...(updates.bio !== undefined ? { bio: updates.bio || null } : {}),
      updated_at: new Date().toISOString(),
    };

    await mockStore.setState(prev => ({
      ...prev,
      profiles: prev.profiles.map(p => p.id === memberId ? updated : p),
    }));

    return { member: updated, error: null };
  },

  /**
   * Deactivate or Reactivate a Family Member (Only Super Admin)
   */
  toggleMemberStatus: async (memberId: string, isActive: boolean): Promise<{ success: boolean; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser || currentUser.role !== 'super_admin') {
      return { success: false, error: 'Unauthorized: Only Super Admin can modify account status.' };
    }

    if (memberId === currentUser.id) {
      return { success: false, error: 'Super Admin cannot deactivate their own account.' };
    }

    if (isLiveSupabaseConfigured) {
      try {
        const { error } = await supabase
          .from('profiles')
          .update({
            is_active: isActive,
            status: isActive ? 'active' : 'suspended',
            updated_at: new Date().toISOString(),
          })
          .eq('id', memberId);

        if (error) return { success: false, error: error.message };

        await familyService.logAudit({
          action: isActive ? 'activate_member' : 'deactivate_member',
          entityType: 'member',
          entityId: memberId,
          details: { isActive },
        });

        return { success: true, error: null };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    }

    await mockStore.setState(prev => ({
      ...prev,
      profiles: prev.profiles.map(p =>
        p.id === memberId ? { ...p, is_active: isActive, status: isActive ? 'active' : 'suspended' } : p
      ),
    }));

    await familyService.logAudit({
      action: isActive ? 'activate_member' : 'deactivate_member',
      entityType: 'member',
      entityId: memberId,
      details: { isActive },
    });

    return { success: true, error: null };
  },

  /**
   * Delete a Family Member (Only Super Admin)
   */
  deleteFamilyMember: async (memberId: string): Promise<{ success: boolean; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser || currentUser.role !== 'super_admin') {
      return { success: false, error: 'Unauthorized: Only Super Admin can delete family members.' };
    }

    if (memberId === currentUser.id || memberId === ALI_ID) {
      return { success: false, error: 'Super Admin cannot delete their own profile.' };
    }

    // Immediately record to deleted members blacklist so member NEVER reappears
    await addDeletedMemberId(memberId);

    // 1. If Live Supabase, remove associated transactions, relationships & profile
    if (isLiveSupabaseConfigured) {
      try {
        // Delete transactions first to avoid foreign key constraint on profiles
        await supabase
          .from('transactions')
          .delete()
          .or(`lender_id.eq.${memberId},borrower_id.eq.${memberId},payer_id.eq.${memberId},receiver_id.eq.${memberId}`);
        await supabase
          .from('family_relationships')
          .delete()
          .or(`member_a_id.eq.${memberId},member_b_id.eq.${memberId}`);
        await supabase
          .from('connections')
          .delete()
          .or(`user_a_id.eq.${memberId},user_b_id.eq.${memberId}`);
        await supabase
          .from('profiles')
          .delete()
          .eq('id', memberId);
      } catch (err: any) {
        console.warn('Notice: Remote delete member:', err.message);
      }
    }

    // 2. Remove from AsyncStorage custom saved members
    try {
      const rawMembers = await AsyncStorage.getItem(SAVED_FAMILY_MEMBERS_KEY);
      if (rawMembers) {
        const existingMembers: UserProfile[] = JSON.parse(rawMembers);
        const filteredMembers = existingMembers.filter(m => m.id !== memberId);
        await AsyncStorage.setItem(SAVED_FAMILY_MEMBERS_KEY, JSON.stringify(filteredMembers));
      }

      // Also clean up any transactions involving this deleted member
      const rawTxs = await AsyncStorage.getItem(SAVED_FAMILY_TRANSACTIONS_KEY);
      if (rawTxs) {
        const existingTxs: Transaction[] = JSON.parse(rawTxs);
        const filteredTxs = existingTxs.filter(
          t => t.payer_id !== memberId &&
               t.receiver_id !== memberId &&
               t.lender_id !== memberId &&
               t.borrower_id !== memberId
        );
        await AsyncStorage.setItem(SAVED_FAMILY_TRANSACTIONS_KEY, JSON.stringify(filteredTxs));
      }

      // Also clean up any relationships involving this deleted member
      const rawRels = await AsyncStorage.getItem(SAVED_FAMILY_RELATIONSHIPS_KEY);
      if (rawRels) {
        const existingRels: FamilyRelationship[] = JSON.parse(rawRels);
        const filteredRels = existingRels.filter(
          r => r.member_a_id !== memberId && r.member_b_id !== memberId
        );
        await AsyncStorage.setItem(SAVED_FAMILY_RELATIONSHIPS_KEY, JSON.stringify(filteredRels));
      }
    } catch (e) {
      console.warn('AsyncStorage delete member notice:', e);
    }

    // 3. Remove from mockStore
    await mockStore.setState(prev => ({
      ...prev,
      profiles: prev.profiles.filter(p => p.id !== memberId),
      relationships: prev.relationships.filter(r => r.member_a_id !== memberId && r.member_b_id !== memberId),
      connections: prev.connections.filter(c => c.user_a_id !== memberId && c.user_b_id !== memberId),
      transactions: prev.transactions.filter(
        t => t.payer_id !== memberId &&
             t.receiver_id !== memberId &&
             t.lender_id !== memberId &&
             t.borrower_id !== memberId
      ),
    }));

    await familyService.logAudit({
      action: 'delete_member',
      entityType: 'member',
      entityId: memberId,
      details: { memberId },
    });

    return { success: true, error: null };
  },

  /**
   * Get all Financial Relationships
   * Super Admin sees all. Family members only see relationships they participate in.
   */
  /**
   * Get all Financial Relationships
   * Super Admin sees all. Family members only see relationships they participate in.
   */
  getFamilyRelationships: async (): Promise<FamilyRelationship[]> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return [];

    let remoteRels: FamilyRelationship[] = [];

    if (isLiveSupabaseConfigured) {
      // 1. Try querying family_relationships table (if present)
      try {
        let query = supabase
          .from('family_relationships')
          .select(`
            id,
            workspace_id,
            member_a_id,
            member_b_id,
            status,
            notes,
            created_at
          `);

        if (currentUser.role !== 'super_admin') {
          query = query.or(`member_a_id.eq.${currentUser.id},member_b_id.eq.${currentUser.id}`);
        }

        const { data, error } = await query;
        if (!error && data) {
          remoteRels = data as unknown as FamilyRelationship[];
        }
      } catch {
        // Table not present in Supabase schema
      }

      // 2. Also check standard connections table in Supabase
      try {
        const { data: connData } = await supabase
          .from('connections')
          .select('id, user_a_id, user_b_id, created_at');

        if (connData && connData.length > 0) {
          for (const c of connData) {
            const minId = c.user_a_id < c.user_b_id ? c.user_a_id : c.user_b_id;
            const maxId = c.user_a_id < c.user_b_id ? c.user_b_id : c.user_a_id;
            const alreadyExists = remoteRels.some(r => 
              (r.member_a_id === minId && r.member_b_id === maxId)
            );
            if (!alreadyExists) {
              remoteRels.push({
                id: c.id,
                workspace_id: WORKSPACE_ID,
                member_a_id: minId,
                member_b_id: maxId,
                status: 'active',
                created_at: c.created_at || new Date().toISOString(),
              });
            }
          }
        }
      } catch {}
    }

    // 3. Merge with custom saved relationships in AsyncStorage
    let customSavedRels: FamilyRelationship[] = [];
    try {
      const raw = await AsyncStorage.getItem(SAVED_FAMILY_RELATIONSHIPS_KEY);
      if (raw) {
        customSavedRels = JSON.parse(raw);
      }
    } catch {}

    // 4. Merge with local state relationships (from mockStore)
    const state = mockStore.getState();
    const allProfiles = await familyService.getFamilyMembers();
    const pMap = new Map(allProfiles.map(p => [p.id, p]));

    const merged = [...remoteRels];
    for (const cr of customSavedRels) {
      const already = merged.some(r =>
        (r.member_a_id === cr.member_a_id && r.member_b_id === cr.member_b_id) ||
        (r.member_a_id === cr.member_b_id && r.member_b_id === cr.member_a_id)
      );
      if (!already) {
        merged.push(cr);
      }
    }

    for (const lr of state.relationships) {
      const already = merged.some(r => 
        (r.member_a_id === lr.member_a_id && r.member_b_id === lr.member_b_id) ||
        (r.member_a_id === lr.member_b_id && r.member_b_id === lr.member_a_id)
      );
      if (!already) {
        merged.push(lr);
      }
    }

    return merged
      .filter(rel => {
        if (rel.status === 'archived') return false;
        if (currentUser.role === 'super_admin') return true;
        return rel.member_a_id === currentUser.id || rel.member_b_id === currentUser.id;
      })
      .map(rel => ({
        ...rel,
        member_a: pMap.get(rel.member_a_id) || rel.member_a,
        member_b: pMap.get(rel.member_b_id) || rel.member_b,
      }));
  },

  /**
   * Create a Financial Relationship between ANY two family members (Only Super Admin)
   */
  createFamilyRelationship: async (member1Id: string, member2Id: string, notes?: string): Promise<{
    relationship: FamilyRelationship | null;
    error: string | null;
  }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser || currentUser.role !== 'super_admin') {
      return { relationship: null, error: 'Unauthorized: Only Super Admin can connect family members.' };
    }

    if (member1Id === member2Id) {
      return { relationship: null, error: 'A financial relationship must connect two different family members.' };
    }

    // Enforce canonical order: member_a_id < member_b_id
    const memberA = member1Id < member2Id ? member1Id : member2Id;
    const memberB = member1Id < member2Id ? member2Id : member1Id;

    // Check duplicate in current relationships
    const currentRels = await familyService.getFamilyRelationships();
    const existing = currentRels.find(
      r => (r.member_a_id === memberA && r.member_b_id === memberB) ||
           (r.member_a_id === memberB && r.member_b_id === memberA)
    );

    if (existing && existing.status !== 'archived') {
      return { relationship: null, error: 'This financial connection already exists.' };
    }

    const allMembers = await familyService.getFamilyMembers();
    const pA = allMembers.find(p => p.id === memberA);
    const pB = allMembers.find(p => p.id === memberB);
    if (!pA || !pB) {
      return { relationship: null, error: 'One or both family members do not exist.' };
    }

    const newRelId = generateUUID();
    let savedRel: FamilyRelationship = {
      id: newRelId,
      workspace_id: WORKSPACE_ID,
      member_a_id: memberA,
      member_b_id: memberB,
      member_a: pA,
      member_b: pB,
      status: 'active',
      notes: notes || null,
      created_at: new Date().toISOString(),
    };

    if (isLiveSupabaseConfigured) {
      // 1. Attempt to insert into family_relationships table (catch schema errors gracefully)
      try {
        const { data, error } = await supabase
          .from('family_relationships')
          .insert({
            workspace_id: WORKSPACE_ID,
            member_a_id: memberA,
            member_b_id: memberB,
            status: 'active',
            notes: notes || null,
          })
          .select()
          .maybeSingle();

        if (!error && data) {
          savedRel = { ...data, member_a: pA, member_b: pB };
        }
      } catch {
        // Schema error or table not found in Supabase - proceed to fallback
      }

      // 2. Also attempt to insert into standard connections table
      try {
        await supabase.from('connections').insert({
          user_a_id: memberA,
          user_b_id: memberB,
        });
      } catch {
        // Supabase RLS or duplicate key - ignored safely
      }
    }

    // 3. Store in local state & AsyncStorage for 100% resilient offline/online synchronization
    const newConn = {
      id: savedRel.id,
      user_a_id: memberA,
      user_b_id: memberB,
      friend: pB,
      created_at: savedRel.created_at,
    };

    try {
      const raw = await AsyncStorage.getItem(SAVED_FAMILY_RELATIONSHIPS_KEY);
      const existing: FamilyRelationship[] = raw ? JSON.parse(raw) : [];
      const updated = [
        savedRel,
        ...existing.filter(r =>
          !(r.member_a_id === memberA && r.member_b_id === memberB) &&
          !(r.member_a_id === memberB && r.member_b_id === memberA)
        ),
      ];
      await AsyncStorage.setItem(SAVED_FAMILY_RELATIONSHIPS_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn('AsyncStorage createFamilyRelationship notice:', e);
    }

    await mockStore.setState(prev => ({
      ...prev,
      relationships: [savedRel, ...prev.relationships.filter(r => 
        !(r.member_a_id === memberA && r.member_b_id === memberB) &&
        !(r.member_a_id === memberB && r.member_b_id === memberA)
      )],
      connections: [newConn, ...prev.connections.filter(c => 
        !(c.user_a_id === memberA && c.user_b_id === memberB) &&
        !(c.user_a_id === memberB && c.user_b_id === memberA)
      )],
    }));

    await familyService.logAudit({
      action: 'create_relationship',
      entityType: 'relationship',
      entityId: savedRel.id,
      details: { memberA, memberB },
    });

    return { relationship: savedRel, error: null };
  },

  /**
   * Archive a Financial Relationship without losing transaction history (Only Super Admin)
   */
  archiveFamilyRelationship: async (relationshipId: string): Promise<{ success: boolean; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser || currentUser.role !== 'super_admin') {
      return { success: false, error: 'Unauthorized: Only Super Admin can archive relationships.' };
    }

    if (isLiveSupabaseConfigured) {
      try {
        await supabase
          .from('family_relationships')
          .update({ status: 'archived', updated_at: new Date().toISOString() })
          .eq('id', relationshipId);
      } catch {}
    }

    try {
      const raw = await AsyncStorage.getItem(SAVED_FAMILY_RELATIONSHIPS_KEY);
      if (raw) {
        const existing: FamilyRelationship[] = JSON.parse(raw);
        const updated = existing.map(r => (r.id === relationshipId ? { ...r, status: 'archived' as const } : r));
        await AsyncStorage.setItem(SAVED_FAMILY_RELATIONSHIPS_KEY, JSON.stringify(updated));
      }
    } catch {}

    await mockStore.setState(prev => ({
      ...prev,
      relationships: prev.relationships.map(r => r.id === relationshipId ? { ...r, status: 'archived' } : r),
    }));

    await familyService.logAudit({
      action: 'archive_relationship',
      entityType: 'relationship',
      entityId: relationshipId,
      details: {},
    });

    return { success: true, error: null };
  },

  /**
   * Get shared ledger summary for a specific relationship
   * Accurately calculates directional gross loans, repayments, and net balance.
   */
  getRelationshipLedgerSummary: async (relationshipId: string): Promise<FamilyRelationshipLedgerSummary | null> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return null;

    let rel: FamilyRelationship | null = null;
    let transactions: Transaction[] = [];

    if (isLiveSupabaseConfigured) {
      try {
        const { data: rData } = await supabase
          .from('family_relationships')
          .select(`
            id,
            workspace_id,
            member_a_id,
            member_b_id,
            status,
            notes,
            created_at
          `)
          .eq('id', relationshipId)
          .maybeSingle();

        if (rData) {
          rel = rData as unknown as FamilyRelationship;
        }
      } catch {}
    }

    if (!rel) {
      const state = mockStore.getState();
      const r = state.relationships.find(x => x.id === relationshipId);
      if (r) {
        rel = r;
      }
    }

    if (!rel) return null;

    // Security check: If family member, must participate in this relationship
    if (currentUser.role !== 'super_admin' && rel.member_a_id !== currentUser.id && rel.member_b_id !== currentUser.id) {
      return null; // Access Denied
    }

    const allMembers = await familyService.getFamilyMembers();
    const pA = allMembers.find(p => p.id === rel!.member_a_id) || rel.member_a;
    const pB = allMembers.find(p => p.id === rel!.member_b_id) || rel.member_b;
    rel = { ...rel, member_a: pA, member_b: pB };

    const allTxs = await getFamilyAllTransactions();
    transactions = allTxs
      .filter(t => !t.is_voided && (
        t.relationship_id === relationshipId ||
        (t.payer_id === rel!.member_a_id && t.receiver_id === rel!.member_b_id) ||
        (t.payer_id === rel!.member_b_id && t.receiver_id === rel!.member_a_id) ||
        (t.lender_id === rel!.member_a_id && t.borrower_id === rel!.member_b_id) ||
        (t.lender_id === rel!.member_b_id && t.borrower_id === rel!.member_a_id)
      ))
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    if (!rel || !rel.member_a || !rel.member_b) return null;

    const idA = rel.member_a_id;
    const idB = rel.member_b_id;

    let aLentToB = 0;
    let bRepaidToA = 0;
    let bLentToA = 0;
    let aRepaidToB = 0;

    transactions.forEach(t => {
      const isRepayment = t.transaction_type === 'REPAYMENT' || t.type === 'SETTLEMENT';
      const lender = t.lender_id || t.payer_id;
      const borrower = t.borrower_id || t.receiver_id;

      if (!isRepayment) {
        // Loan
        if (lender === idA && borrower === idB) {
          aLentToB += Number(t.amount);
        } else if (lender === idB && borrower === idA) {
          bLentToA += Number(t.amount);
        }
      } else {
        // Repayment
        // Repayment from B to A (reduces A's loan to B)
        // Note: In repayment, payer is the borrower who returns money to lender
        if (t.payer_id === idB && t.receiver_id === idA) {
          bRepaidToA += Number(t.amount);
        } else if (t.payer_id === idA && t.receiver_id === idB) {
          aRepaidToB += Number(t.amount);
        }
      }
    });

    const outstandingAToB = Math.max(0, aLentToB - bRepaidToA);
    const outstandingBToA = Math.max(0, bLentToA - aRepaidToB);
    const netBalance = outstandingAToB - outstandingBToA; // >0: B owes A net; <0: A owes B net

    return {
      relationshipId,
      memberA: rel.member_a,
      memberB: rel.member_b,
      aLentToB,
      bRepaidToA,
      bLentToA,
      aRepaidToB,
      outstandingAToB,
      outstandingBToA,
      netBalance,
      transactions,
    };
  },

  /**
   * Super Admin Dashboard Summary
   */
  getSuperAdminDashboardSummary: async (): Promise<FamilyAdminDashboardSummary> => {
    const members = await familyService.getFamilyMembers();
    const relationships = await familyService.getFamilyRelationships();

    const allTxs = (await getFamilyAllTransactions()).filter(t => !t.is_voided);

    // Calculate member summaries without double counting
    const memberSummaries: FamilyMemberSummary[] = members.map(m => {
      const mId = m.id;
      let totalLent = 0;
      let totalRepaidToMe = 0;
      let totalBorrowed = 0;
      let totalRepaidByMe = 0;

      allTxs.forEach(t => {
        const isRepayment = t.transaction_type === 'REPAYMENT' || t.type === 'SETTLEMENT';
        const lender = t.lender_id || t.payer_id;
        const borrower = t.borrower_id || t.receiver_id;

        if (!isRepayment) {
          if (lender === mId) totalLent += Number(t.amount);
          if (borrower === mId) totalBorrowed += Number(t.amount);
        } else {
          // Repayment received by lender
          if (t.receiver_id === mId) totalRepaidToMe += Number(t.amount);
          // Repayment paid by borrower
          if (t.payer_id === mId) totalRepaidByMe += Number(t.amount);
        }
      });

      const outstandingReceivables = Math.max(0, totalLent - totalRepaidToMe);
      const outstandingPayables = Math.max(0, totalBorrowed - totalRepaidByMe);
      const netBalance = outstandingReceivables - outstandingPayables;

      const connCount = relationships.filter(
        r => r.member_a_id === mId || r.member_b_id === mId
      ).length;

      return {
        id: mId,
        name: m.full_name,
        username: m.username,
        role: m.role,
        isActive: m.is_active !== false,
        avatarUrl: m.avatar_url,
        connectionCount: connCount,
        totalLent,
        totalBorrowed,
        outstandingReceivables,
        outstandingPayables,
        netBalance,
      };
    });

    // Part 4: Super Admin personal financial records only (Ali as lender or borrower)
    const currentUser = await authService.getCurrentUser();
    const adminId = currentUser?.id || ALI_ID;

    const adminTxs = allTxs.filter(t =>
      t.lender_id === adminId ||
      t.borrower_id === adminId ||
      t.payer_id === adminId ||
      t.receiver_id === adminId
    );

    let totalMoneyLent = 0;
    let totalRepaymentsReceived = 0;
    let totalMoneyBorrowed = 0;
    let totalRepaymentsPaid = 0;
    let totalRepaymentsRecorded = 0;

    adminTxs.forEach(t => {
      const isRepayment = t.transaction_type === 'REPAYMENT' || t.type === 'SETTLEMENT';
      const lender = t.lender_id || t.payer_id;
      const borrower = t.borrower_id || t.receiver_id;
      const amt = Number(t.amount);

      if (!isRepayment) {
        if (lender === adminId) totalMoneyLent += amt;
        if (borrower === adminId) totalMoneyBorrowed += amt;
      } else {
        totalRepaymentsRecorded += amt;
        if (t.receiver_id === adminId || lender === adminId) totalRepaymentsReceived += amt;
        if (t.payer_id === adminId || borrower === adminId) totalRepaymentsPaid += amt;
      }
    });

    const totalOutstandingReceivables = Math.max(0, totalMoneyLent - totalRepaymentsReceived);
    const totalOutstandingPayables = Math.max(0, totalMoneyBorrowed - totalRepaymentsPaid);
    const netBalance = totalOutstandingReceivables - totalOutstandingPayables;

    return {
      totalMembers: members.length,
      totalRelationships: relationships.length,
      totalMoneyLent,
      totalMoneyBorrowed,
      totalOutstandingReceivables,
      totalOutstandingPayables,
      netBalance,
      totalRepaymentsRecorded,
      recentTransactions: adminTxs.slice(0, 10),
      members: memberSummaries,
      relationships,
    };
  },

  /**
   * Log an administrative or financial action
   */
  logAudit: async (entry: {
    action: string;
    entityType: 'member' | 'relationship' | 'transaction' | 'workspace';
    entityId: string;
    details: Record<string, any>;
  }): Promise<void> => {
    const currentUser = await authService.getCurrentUser();
    const actorId = currentUser ? currentUser.id : ALI_ID;

    if (isLiveSupabaseConfigured) {
      try {
        await supabase.from('family_audit_logs').insert({
          workspace_id: WORKSPACE_ID,
          actor_id: actorId,
          action: entry.action,
          entity_type: entry.entityType,
          entity_id: entry.entityId,
          details: entry.details,
        });
      } catch {}
      return;
    }

    const state = mockStore.getState();
    const newLog: FamilyAuditLog = {
      id: generateUUID(),
      workspace_id: WORKSPACE_ID,
      actor_id: actorId,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId,
      details: entry.details,
      created_at: new Date().toISOString(),
    };

    await mockStore.setState(prev => ({
      ...prev,
      auditLogs: [newLog, ...prev.auditLogs],
    }));
  },
};
