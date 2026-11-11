import { supabase, isLiveSupabaseConfigured } from './supabase';
import { mockStore } from './mockDataStore';
import { authService } from './authService';
import { ManualContact } from '../types';
import { generateUUID } from '../utils/helpers';

const inFlightContacts = new Set<string>();

export const manualContactService = {
  getManualContacts: async (): Promise<ManualContact[]> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return [];

    if (isLiveSupabaseConfigured) {
      const { data, error } = await supabase
        .from('manual_contacts')
        .select('*')
        .eq('owner_id', currentUser.id)
        .order('name', { ascending: true });

      if (error) {
        console.error('getManualContacts error:', error);
        return [];
      }
      return data as ManualContact[];
    }

    // Demo Mode
    const state = mockStore.getState();
    return state.manualContacts.filter(m => m.owner_id === currentUser.id);
  },

  createManualContact: async (
    name: string,
    phone?: string,
    notes?: string
  ): Promise<{ contact: ManualContact | null; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return { contact: null, error: 'Not authenticated' };

    const cleanName = name.trim();
    if (!cleanName) return { contact: null, error: 'Contact name is required' };

    const lockKey = `${currentUser.id}_${cleanName.toLowerCase()}`;
    if (inFlightContacts.has(lockKey)) {
      return { contact: null, error: 'Contact is already being created, please wait.' };
    }
    inFlightContacts.add(lockKey);
    setTimeout(() => inFlightContacts.delete(lockKey), 1200);

    if (isLiveSupabaseConfigured) {
      const { data, error } = await supabase
        .from('manual_contacts')
        .insert({
          owner_id: currentUser.id,
          name: name.trim(),
          phone: phone ? phone.trim() : null,
          notes: notes ? notes.trim() : null,
        })
        .select()
        .single();

      if (error) return { contact: null, error: error.message };
      return { contact: data as ManualContact, error: null };
    }

    // Demo Mode
    const newContact: ManualContact = {
      id: generateUUID(),
      owner_id: currentUser.id,
      name: name.trim(),
      phone: phone ? phone.trim() : null,
      notes: notes ? notes.trim() : null,
      created_at: new Date().toISOString(),
    };

    await mockStore.setState(prev => ({
      ...prev,
      manualContacts: [...prev.manualContacts, newContact],
    }));

    return { contact: newContact, error: null };
  },

  updateManualContact: async (
    id: string,
    name: string,
    phone?: string,
    notes?: string
  ): Promise<{ success: boolean; error: string | null }> => {
    if (isLiveSupabaseConfigured) {
      const { error } = await supabase
        .from('manual_contacts')
        .update({
          name: name.trim(),
          phone: phone ? phone.trim() : null,
          notes: notes ? notes.trim() : null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id);

      if (error) return { success: false, error: error.message };
      return { success: true, error: null };
    }

    // Demo Mode
    await mockStore.setState(prev => ({
      ...prev,
      manualContacts: prev.manualContacts.map(c =>
        c.id === id ? { ...c, name: name.trim(), phone: phone || null, notes: notes || null } : c
      ),
    }));

    return { success: true, error: null };
  },

  deleteManualContact: async (id: string): Promise<{ success: boolean; error: string | null }> => {
    if (isLiveSupabaseConfigured) {
      try {
        await supabase.from('transactions').delete().eq('manual_contact_id', id);
        const { error } = await supabase.from('manual_contacts').delete().eq('id', id);
        if (error) return { success: false, error: error.message };
        return { success: true, error: null };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    }

    // Demo Mode
    await mockStore.setState(prev => ({
      ...prev,
      manualContacts: prev.manualContacts.filter(c => c.id !== id),
      transactions: prev.transactions.filter(t => t.manual_contact_id !== id),
    }));

    return { success: true, error: null };
  },
};
