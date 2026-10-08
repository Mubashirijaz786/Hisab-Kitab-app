import { Category } from '../types';

export const CATEGORIES: Category[] = [
  { id: 'loan', name: 'Personal Loan', icon: 'cash-outline', color: '#10B981' },
  { id: 'food', name: 'Food & Dining', icon: 'restaurant-outline', color: '#F59E0B' },
  { id: 'shopping', name: 'Shopping', icon: 'cart-outline', color: '#EC4899' },
  { id: 'travel', name: 'Travel & Fuel', icon: 'car-outline', color: '#3B82F6' },
  { id: 'bills', name: 'Bills & Utilities', icon: 'receipt-outline', color: '#8B5CF6' },
  { id: 'business', name: 'Business', icon: 'briefcase-outline', color: '#6366F1' },
  { id: 'other', name: 'Other', icon: 'ellipsis-horizontal-circle-outline', color: '#64748B' },
];

export const getCategoryById = (id: string): Category => {
  return CATEGORIES.find(c => c.id === id) || CATEGORIES[CATEGORIES.length - 1];
};
