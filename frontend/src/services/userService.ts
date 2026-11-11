import { getDb, generateId } from '../database/db';

export interface User {
  id: string;
  name: string;
  phone?: string;
  createdAt: string;
  balance?: number;
}

export const userService = {
  getUsers: (): User[] => {
    const db = getDb();
    const users = db.getAllSync<User>('SELECT * FROM users ORDER BY name ASC');
    
    // Attach net balance for each user (sum of all balances where they are the primary user)
    return users.map(user => {
      const balanceData = db.getFirstSync<{ total: number }>(
        'SELECT SUM(balance) as total FROM balances WHERE user_id = ?',
        [user.id]
      );
      return {
        ...user,
        balance: balanceData?.total || 0
      };
    });
  },

  getUserById: (id: string): User | null => {
    const db = getDb();
    const user = db.getFirstSync<User>('SELECT * FROM users WHERE id = ?', [id]);
    if (!user) return null;

    const balanceData = db.getFirstSync<{ total: number }>(
      'SELECT SUM(balance) as total FROM balances WHERE user_id = ?',
      [id]
    );
    return {
      ...user,
      balance: balanceData?.total || 0
    };
  },

  createUser: (name: string, phone?: string): User => {
    const db = getDb();
    const id = generateId();
    const createdAt = new Date().toISOString();
    
    db.runSync(
      'INSERT INTO users (id, name, phone, createdAt) VALUES (?, ?, ?, ?)',
      [id, name, phone || null, createdAt]
    );

    return { id, name, phone, createdAt, balance: 0 };
  },

  updateUser: (id: string, name: string, phone?: string) => {
    const db = getDb();
    db.runSync(
      'UPDATE users SET name = ?, phone = ? WHERE id = ?',
      [name, phone || null, id]
    );
  },

  deleteUser: (id: string) => {
    const db = getDb();
    db.runSync('DELETE FROM users WHERE id = ?', [id]);
    // Transactions and balances will be deleted via ON DELETE CASCADE
  }
};
