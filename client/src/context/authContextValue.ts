import { createContext } from 'react';
import type { User } from '../types';

export interface AuthContextValue {
  user: User | null;
  loading: boolean;
  signIn: (credential: string) => Promise<User>;
  signOut: () => Promise<void>;
  updateProfile: (changes: Pick<User, 'emailUpdates'>) => Promise<void>;
  // ask the server again, eg after opening a shop made this person an owner
  refreshUser: () => Promise<void>;
}

// kept apart from the provider component so React fast refresh works
export const AuthContext = createContext<AuthContextValue | null>(null);
