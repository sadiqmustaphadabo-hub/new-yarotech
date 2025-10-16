import { supabase } from '@/integrations/supabase/client';

export interface Customer {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  created_at: string;
}

export interface Product {
  id: string;
  name: string;
  price: number;
  description?: string;
  created_at: string;
}

export interface Sale {
  id: string;
  customer_id?: string;
  sale_date: string;
  total: number;
  issuer_name: string;
  created_at: string;
}

export interface SaleItem {
  id: string;
  sale_id: string;
  product_id?: string;
  product_name: string;
  quantity: number;
  price: number;
  created_at: string;
}

export interface SaleWithDetails extends Sale {
  customer?: Customer;
  sale_items: SaleItem[];
}

export const supabaseApi = {
  async getCustomers() {
    const { data, error } = await supabase
      .from('customers')
      .select('*')
      .order('name');

    if (error) throw error;
    return data;
  },

  async createCustomer(customer: Omit<Customer, 'id' | 'created_at'>) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await supabase
      .from('customers')
      .insert([{ ...customer, user_id: user.id }])
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async getProducts() {
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .order('name');

    if (error) throw error;
    return data;
  },

  async createProduct(product: Omit<Product, 'id' | 'created_at'>) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await supabase
      .from('products')
      .insert([{ ...product, user_id: user.id }])
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async getSales() {
    const { data, error } = await supabase
      .from('sales')
      .select(`
        *,
        customer:customers(*),
        sale_items(*)
      `)
      .order('sale_date', { ascending: false });

    if (error) throw error;
    return data as SaleWithDetails[];
  },

  async getSale(id: string) {
    const { data, error } = await supabase
      .from('sales')
      .select(`
        *,
        customer:customers(*),
        sale_items(*)
      `)
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    return data as SaleWithDetails | null;
  },

  async createSale(saleData: {
    customer_name: string;
    issuer_name: string;
    sale_items: Array<{
      product_id?: string;
      product_name: string;
      quantity: number;
      price: number;
    }>;
  }) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    let customerId: string | undefined;

    if (saleData.customer_name) {
      const { data: existingCustomer } = await supabase
        .from('customers')
        .select('id')
        .eq('name', saleData.customer_name)
        .maybeSingle();

      if (existingCustomer) {
        customerId = existingCustomer.id;
      } else {
        const { data: newCustomer, error: customerError } = await supabase
          .from('customers')
          .insert([{
            name: saleData.customer_name,
            user_id: user.id
          }])
          .select()
          .single();

        if (customerError) throw customerError;
        customerId = newCustomer.id;
      }
    }

    const total = saleData.sale_items.reduce(
      (sum, item) => sum + item.quantity * item.price,
      0
    );

    const { data: sale, error: saleError } = await supabase
      .from('sales')
      .insert([{
        user_id: user.id,
        customer_id: customerId,
        issuer_name: saleData.issuer_name,
        total,
      }])
      .select()
      .single();

    if (saleError) throw saleError;

    const saleItems = saleData.sale_items.map(item => ({
      sale_id: sale.id,
      product_id: item.product_id,
      product_name: item.product_name,
      quantity: item.quantity,
      price: item.price,
    }));

    const { error: itemsError } = await supabase
      .from('sale_items')
      .insert(saleItems);

    if (itemsError) throw itemsError;

    return this.getSale(sale.id);
  },

  async sendInvoiceEmail(invoiceData: {
    invoiceId: string;
    customerName: string;
    saleDate: string;
    total: number;
    issuerName: string;
    pdfBase64: string;
  }) {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('Not authenticated');

    const response = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-invoice-email`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(invoiceData),
      }
    );

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to send email');
    }

    return response.json();
  },
};
