import { checkRateLimit, getClientIp } from './rate-limit';

describe('checkRateLimit', () => {
  it('permite requisições dentro do limite', () => {
    const key = `test-${Date.now()}-a`;
    for (let i = 0; i < 5; i++) {
      const result = checkRateLimit(key, 5, 60_000);
      expect(result.allowed).toBe(true);
    }
  });

  it('bloqueia a partir da requisição que excede o limite', () => {
    const key = `test-${Date.now()}-b`;
    const results = Array.from({ length: 7 }, () => checkRateLimit(key, 5, 60_000).allowed);
    expect(results).toEqual([true, true, true, true, true, false, false]);
  });

  it('não deixa remaining ficar negativo depois de bloqueado', () => {
    const key = `test-${Date.now()}-c`;
    for (let i = 0; i < 10; i++) checkRateLimit(key, 3, 60_000);
    const result = checkRateLimit(key, 3, 60_000);
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it('trata cada chave (ex: IP) de forma independente', () => {
    const keyA = `test-${Date.now()}-d1`;
    const keyB = `test-${Date.now()}-d2`;
    for (let i = 0; i < 5; i++) checkRateLimit(keyA, 5, 60_000);

    expect(checkRateLimit(keyA, 5, 60_000).allowed).toBe(false);
    expect(checkRateLimit(keyB, 5, 60_000).allowed).toBe(true);
  });

  it('libera de novo depois que a janela de tempo expira', () => {
    const key = `test-${Date.now()}-e`;
    expect(checkRateLimit(key, 1, 1).allowed).toBe(true);
    expect(checkRateLimit(key, 1, 1).allowed).toBe(false);

    return new Promise((resolve) => {
      setTimeout(() => {
        expect(checkRateLimit(key, 1, 1).allowed).toBe(true);
        resolve(undefined);
      }, 20);
    });
  });
});

describe('getClientIp', () => {
  it('usa o primeiro IP de x-forwarded-for quando presente', () => {
    const req = { headers: { 'x-forwarded-for': '203.0.113.5, 10.0.0.1' } };
    expect(getClientIp(req)).toBe('203.0.113.5');
  });

  it('lida com x-forwarded-for vindo como array (alguns proxies mandam assim)', () => {
    const req = { headers: { 'x-forwarded-for': ['203.0.113.9', '10.0.0.1'] } };
    expect(getClientIp(req)).toBe('203.0.113.9');
  });

  it('cai para x-real-ip quando x-forwarded-for não existe', () => {
    const req = { headers: { 'x-real-ip': '198.51.100.7' } };
    expect(getClientIp(req)).toBe('198.51.100.7');
  });

  it('retorna "unknown" quando nenhum header de IP existe', () => {
    const req = { headers: {} };
    expect(getClientIp(req)).toBe('unknown');
  });
});
