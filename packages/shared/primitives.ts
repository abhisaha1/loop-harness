import { z } from 'zod';
export const id = z.string().min(1).max(128);
export const text = z.string().min(1).max(16000);
export const timezone = z.string().refine((v) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: v });
    return true;
  } catch {
    return false;
  }
}, 'Invalid timezone');
