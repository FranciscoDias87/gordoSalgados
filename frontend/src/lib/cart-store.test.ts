import { useCartStore } from './cart-store';

describe('cart store hydration', () => {
  beforeEach(() => {
    localStorage.clear();
    useCartStore.setState({ items: [] });
  });

  it('hydrates persisted items only when rehydrate is called', async () => {
    const item = {
      product_id: 'product-1',
      name: 'Coxinha',
      unit_price: 8.5,
      qty: 2,
    };
    localStorage.setItem(
      'gordo-salgados-cart',
      JSON.stringify({ state: { items: [item] }, version: 0 })
    );

    expect(useCartStore.getState().items).toEqual([]);

    await useCartStore.persist.rehydrate();

    expect(useCartStore.getState().items).toEqual([item]);
  });
});
