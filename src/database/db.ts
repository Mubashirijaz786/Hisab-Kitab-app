import * as SQLite from 'expo-sqlite';
import { SCHEMA } from './schema';

const DB_NAME = 'hisab_kitab_v2.db';
let db: SQLite.SQLiteDatabase;

export const getDb = () => {
  if (!db) {
    db = SQLite.openDatabaseSync(DB_NAME);
    db.execSync(SCHEMA);
    
    // Simple migration for existing installs
    try {
        db.execSync("ALTER TABLE transactions ADD COLUMN is_edited INTEGER DEFAULT 0;");
    } catch (e) {
        // Column probably already exists, which is fine
    }
  }
  return db;
};

export const generateId = () => 
  Date.now().toString(36) + Math.random().toString(36).substring(2, 9);
