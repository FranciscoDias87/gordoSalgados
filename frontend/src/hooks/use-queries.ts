import { useQuery, useMutation } from '@tanstack/react-query';
import { queryClient } from '@/lib/query-client';
import { apiFetch } from '@/lib/api-client';
import type { AdminFormValues } from '@/components/admin/admin-form';
import type { AdminProduct } from '@/components/admin/product-form';

type ProductMutation = Partial<AdminProduct> & { id?: string };
type AdminMutation = Partial<AdminFormValues> & { id?: string };

/**
 * Hook para buscar produtos com cache
 */
export function useProducts() {
  return useQuery({
    queryKey: ['products'],
    queryFn: async () => {
      const response = await apiFetch('/api/products');
      
      if (!response.ok) {
        throw new Error('Falha ao buscar produtos');
      }
      
      return response.json();
    },
  });
}

/**
 * Hook para buscar um produto específico
 */
export function useProduct(productId: string) {
  return useQuery({
    queryKey: ['product', productId],
    queryFn: async () => {
      const response = await apiFetch(`/api/products/${productId}`);
      
      if (!response.ok) {
        throw new Error('Falha ao buscar produto');
      }
      
      return response.json();
    },
    enabled: !!productId,
  });
}

/**
 * Hook para buscar admins com cache
 */
export function useAdmins() {
  return useQuery({
    queryKey: ['admins'],
    queryFn: async () => {
      const response = await apiFetch('/api/admins');
      
      if (!response.ok) {
        throw new Error('Falha ao buscar admins');
      }
      
      return response.json();
    },
  });
}

/**
 * Hook para buscar um admin específico
 */
export function useAdmin(adminId: string) {
  return useQuery({
    queryKey: ['admin', adminId],
    queryFn: async () => {
      const response = await apiFetch(`/api/admin/${adminId}`);
      
      if (!response.ok) {
        throw new Error('Falha ao buscar admin');
      }
      
      return response.json();
    },
    enabled: !!adminId,
  });
}

/**
 * Hook para criar/atualizar produto
 */
export function useUpsertProduct() {
  return useMutation({
    mutationFn: async (product: ProductMutation) => {
      const isUpdating = !!product.id;
      const method = isUpdating ? 'PATCH' : 'POST';
      const url = isUpdating ? `/api/products/${product.id}` : '/api/products';

      const response = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(product),
      });

      if (!response.ok) {
        throw new Error('Falha ao salvar produto');
      }

      return response.json();
    },
    onSuccess: () => {
      // Invalidar queries relacionadas ao produto
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['product'] });
    },
  });
}

/**
 * Hook para deletar produto
 */
export function useDeleteProduct() {
  return useMutation({
    mutationFn: async (productId: string) => {
      const response = await apiFetch(`/api/products/${productId}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        throw new Error('Falha ao deletar produto');
      }

      return response.json();
    },
    onSuccess: () => {
      // Invalidar queries relacionadas ao produto
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
  });
}

/**
 * Hook para criar/atualizar admin
 */
export function useUpsertAdmin() {
  return useMutation({
    mutationFn: async (admin: AdminMutation) => {
      const isUpdating = !!admin.id;
      const method = isUpdating ? 'PATCH' : 'POST';
      const url = isUpdating ? `/api/admins/${admin.id}` : '/api/admins';

      const response = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(admin),
      });

      if (!response.ok) {
        throw new Error('Falha ao salvar admin');
      }

      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admins'] });
      queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
  });
}

/**
 * Hook para deletar admin
 */
export function useDeleteAdmin() {
  return useMutation({
    mutationFn: async (adminId: string) => {
      const response = await apiFetch(`/api/admins/${adminId}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        throw new Error('Falha ao deletar admin');
      }

      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admins'] });
    },
  });
}
