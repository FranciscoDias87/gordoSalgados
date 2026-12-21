export interface Category {
  id: string;
  name: string;
  display_order: number;
  active: boolean;
}

export interface Product {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  available: boolean;
  display_order: number;
  created_at?: string;
  updated_at?: string;
  categories?: Category | null;
}

export interface OrderItem {
  product_id: string;
  name: string;
  qty: number;
  unit_price: number;
  notes?: string;
}

export interface Order {
  id: string;
  order_number: number;
  customer_name: string;
  customer_phone: string;
  items: OrderItem[];
  subtotal: number;
  delivery_fee: number;
  total: number;
  delivery_type: 'entrega' | 'retirada';
  address: string | null;
  status: 'pendente' | 'confirmado' | 'preparo' | 'saiu_entrega' | 'concluido' | 'cancelado';
  whatsapp_message_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Admin {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: 'super_admin' | 'editor' | 'viewer';
  is_active: boolean;
  last_login?: string;
  created_at?: string;
  updated_at?: string;
}

export interface RestaurantSettings {
  id: string;
  name: string;
  whatsapp_phone_number_id: string;
  whatsapp_number: string;
  delivery_fee: number;
  is_open: boolean;
}
