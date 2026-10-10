import type {
  AccountingSummary,
  ApiResponse,
  Counterparty,
  ExpenseBreakdown,
  FinancialCategory,
  FinancialTransaction,
  FinancialAttachment,
  PaginatedResponse,
  ProfitabilityReport,
} from '@agrisense/types';
import type {
  AccountingReportFilters,
  CounterpartyInput,
  FinancialTransactionFilters,
  FinancialTransactionInput,
} from '@agrisense/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../services/api-client';

export const accountingKeys = {
  all: ['accounting'] as const,
  summary: (filters: Partial<AccountingReportFilters>) =>
    ['accounting', 'summary', filters] as const,
  transactions: (filters: Partial<FinancialTransactionFilters>) =>
    ['accounting', 'transactions', filters] as const,
  transaction: (id?: string) => ['accounting', 'transaction', id] as const,
  categories: (type: 'expenses' | 'income') => ['accounting', 'categories', type] as const,
  counterparties: ['accounting', 'counterparties'] as const,
  report: (name: string, filters: Partial<AccountingReportFilters>) =>
    ['accounting', 'reports', name, filters] as const,
};

export function useAccountingSummary(filters: Partial<AccountingReportFilters> = {}) {
  return useQuery({
    queryKey: accountingKeys.summary(filters),
    queryFn: async () =>
      (await apiClient.get<ApiResponse<AccountingSummary>>(`/accounting/summary${query(filters)}`))
        .data.data,
  });
}

export function useFinancialTransactions(filters: Partial<FinancialTransactionFilters> = {}) {
  return useQuery({
    queryKey: accountingKeys.transactions(filters),
    queryFn: async () =>
      (
        await apiClient.get<ApiResponse<PaginatedResponse<FinancialTransaction>>>(
          `/accounting/transactions${query(filters)}`,
        )
      ).data.data,
  });
}

export function useFinancialTransaction(id?: string) {
  return useQuery({
    queryKey: accountingKeys.transaction(id),
    enabled: Boolean(id),
    queryFn: async () =>
      (await apiClient.get<ApiResponse<FinancialTransaction>>(`/accounting/transactions/${id}`))
        .data.data,
  });
}

export function useFinancialCategories(type: 'expenses' | 'income') {
  return useQuery({
    queryKey: accountingKeys.categories(type),
    queryFn: async () =>
      (await apiClient.get<ApiResponse<FinancialCategory[]>>(`/accounting/categories/${type}`)).data
        .data,
  });
}

export function useCounterparties() {
  return useQuery({
    queryKey: accountingKeys.counterparties,
    queryFn: async () =>
      (await apiClient.get<ApiResponse<Counterparty[]>>('/accounting/counterparties')).data.data,
  });
}

export function useExpenseBreakdown(filters: Partial<AccountingReportFilters> = {}) {
  return useQuery({
    queryKey: accountingKeys.report('expense-breakdown', filters),
    queryFn: async () =>
      (
        await apiClient.get<ApiResponse<ExpenseBreakdown[]>>(
          `/accounting/reports/expense-breakdown${query(filters)}`,
        )
      ).data.data,
  });
}

export function useMonthlyAccounting(filters: Partial<AccountingReportFilters> = {}) {
  return useQuery({
    queryKey: accountingKeys.report('monthly', filters),
    queryFn: async () =>
      (
        await apiClient.get<ApiResponse<Array<ProfitabilityReport & { month: string }>>>(
          `/accounting/reports/monthly${query(filters)}`,
        )
      ).data.data,
  });
}

export function useFarmProfitability(filters: Partial<AccountingReportFilters> = {}) {
  return useQuery({
    queryKey: accountingKeys.report('farm-profitability', filters),
    queryFn: async () =>
      (
        await apiClient.get<
          ApiResponse<Array<ProfitabilityReport & { farmId: string; farmName: string }>>
        >(`/accounting/reports/farm-profitability${query(filters)}`)
      ).data.data,
  });
}

export function useCropProfitability(filters: Partial<AccountingReportFilters> = {}) {
  return useQuery({
    queryKey: accountingKeys.report('crop-profitability', filters),
    queryFn: async () =>
      (
        await apiClient.get<
          ApiResponse<
            Array<
              ProfitabilityReport & {
                cropCycleId: string;
                cropCycleName: string;
                cropName: string;
                cultivationArea: string;
                areaUnit: string;
              }
            >
          >
        >(`/accounting/reports/crop-profitability${query(filters)}`)
      ).data.data,
  });
}

export function useSaveFinancialTransaction(type: 'EXPENSE' | 'INCOME', id?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: FinancialTransactionInput) => {
      const endpoint = id
        ? `/accounting/transactions/${id}`
        : type === 'EXPENSE'
          ? '/accounting/expenses'
          : '/accounting/income';
      const response = id
        ? await apiClient.patch<ApiResponse<FinancialTransaction>>(endpoint, input)
        : await apiClient.post<ApiResponse<FinancialTransaction>>(endpoint, input);
      return response.data.data;
    },
    onSuccess: (transaction) => {
      client.setQueryData(accountingKeys.transaction(transaction.id), transaction);
      void invalidateAccounting(client);
    },
  });
}

export function useDeleteFinancialTransaction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/accounting/transactions/${id}`),
    onSuccess: () => void invalidateAccounting(client),
  });
}

export function useCreateCounterparty() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: CounterpartyInput) =>
      (await apiClient.post<ApiResponse<Counterparty>>('/accounting/counterparties', input)).data
        .data,
    onSuccess: () => void client.invalidateQueries({ queryKey: accountingKeys.counterparties }),
  });
}

export function useSaveCounterparty(id?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: CounterpartyInput) =>
      (id
        ? await apiClient.patch<ApiResponse<Counterparty>>(
            `/accounting/counterparties/${id}`,
            input,
          )
        : await apiClient.post<ApiResponse<Counterparty>>('/accounting/counterparties', input)
      ).data.data,
    onSuccess: () => void client.invalidateQueries({ queryKey: accountingKeys.counterparties }),
  });
}

export function useDeleteCounterparty() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/accounting/counterparties/${id}`),
    onSuccess: () => void client.invalidateQueries({ queryKey: accountingKeys.counterparties }),
  });
}

export function useAttachmentActions(transactionId: string) {
  const client = useQueryClient();
  const refresh = () =>
    client.invalidateQueries({ queryKey: accountingKeys.transaction(transactionId) });
  return {
    upload: useMutation({
      mutationFn: async (input: {
        type: FinancialAttachment['type'];
        originalName: string;
        mimeType: string;
        contentBase64: string;
      }) =>
        (
          await apiClient.post<ApiResponse<FinancialAttachment>>(
            `/accounting/transactions/${transactionId}/attachments`,
            input,
          )
        ).data.data,
      onSuccess: () => void refresh(),
    }),
    remove: useMutation({
      mutationFn: (id: string) => apiClient.delete(`/accounting/attachments/${id}`),
      onSuccess: () => void refresh(),
    }),
  };
}

export async function downloadAccountingExport() {
  const response = await apiClient.get<Blob>('/accounting/export/transactions', {
    responseType: 'blob',
  });
  const url = URL.createObjectURL(response.data);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'agrisense-transactions.csv';
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function downloadAttachment(id: string, name: string) {
  const response = await apiClient.get<Blob>(`/accounting/attachments/${id}/content`, {
    responseType: 'blob',
  });
  const url = URL.createObjectURL(response.data);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

function invalidateAccounting(client: ReturnType<typeof useQueryClient>) {
  void client.invalidateQueries({ queryKey: accountingKeys.all });
  void client.invalidateQueries({ queryKey: ['dashboard'] });
  void client.invalidateQueries({ queryKey: ['farms'] });
  void client.invalidateQueries({ queryKey: ['fields'] });
  return client.invalidateQueries({ queryKey: ['crops'] });
}

function query(filters: object) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters))
    if (value !== undefined && value !== '') params.set(key, String(value));
  const suffix = params.toString();
  return suffix ? `?${suffix}` : '';
}
