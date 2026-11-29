/**
 * Vaultify Base Service Interface
 * Service implementations in subsequent phases will adhere to this contract.
 */
export interface BaseServiceResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

