import { createContext } from 'react';
import type { ShopDirectory } from '../api/shops';

export interface ShopsValue extends ShopDirectory {
  loading: boolean;
  reload: () => void;
}

export const EMPTY_SHOPS: ShopDirectory = {
  shops: [],
  owned: [],
  staff: [],
  emailEnabled: false,
  isAdmin: false,
};

// kept apart from the provider component so React fast refresh works
export const ShopsContext = createContext<ShopsValue>({
  ...EMPTY_SHOPS,
  loading: true,
  reload: () => undefined,
});
