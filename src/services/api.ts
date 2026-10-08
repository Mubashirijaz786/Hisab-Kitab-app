import { userService } from './userService';
import { transactionService } from './transactionService';
import { authService } from './authService';

export * from './userService';
export * from './transactionService';
export * from './authService';
export * from './connectionService';
export * from './manualContactService';
export * from './notificationService';
export * from './exportService';

// Legacy mapping for backwards compatibility
export const getUsers = async () => userService.getUsers();
export const createUser = async (name: string) => userService.createUser(name);
export const deleteUser = async (id: string) => userService.deleteUser(id);
export const updateUser = async (id: string, name: string) => userService.updateUser(id, name);
export const getUserDetails = async (id: string) => userService.getUserById(id);
