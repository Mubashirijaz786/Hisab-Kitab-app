import axios from 'axios';

// Ensure to use the correct IP address or localhost depending on your environment (e.g., emulator vs physical device)
// For Android Emulator, use 10.0.2.2 instead of localhost
// For iOS Simulator or Web, localhost is fine
const API_URL = 'http://10.0.2.2:5000'; // Fallback to localhost if not on android emulator

const api = axios.create({
    baseURL: API_URL,
});

export const getUsers = async () => {
    const response = await api.get('/users');
    return response.data;
};

export const createUser = async (name: string) => {
    const response = await api.post('/users', { name });
    return response.data;
};

export const deleteUser = async (id: string) => {
    const response = await api.delete(`/users/${id}`);
    return response.data;
};

export const getUserDetails = async (id: string) => {
    const response = await api.get(`/users/${id}`);
    return response.data;
};

export const addTransaction = async (userId: string, amount: number, type: 'taken' | 'returned', note: string) => {
    const response = await api.post('/transactions', { userId, amount, type, note });
    return response.data;
};

export const getTransactions = async (userId: string, type?: 'taken' | 'returned') => {
    const url = type ? `/transactions/${userId}?type=${type}` : `/transactions/${userId}`;
    const response = await api.get(url);
    return response.data;
};

export const deleteTransaction = async (id: string) => {
    const response = await api.delete(`/transactions/${id}`);
    return response.data;
};

export default api;
