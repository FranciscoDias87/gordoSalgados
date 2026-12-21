import request from "supertest";
import { createApp } from "../server";
import { adminProductService } from "../lib/supabase";
import { AuthService } from "../lib/auth";
import type { Product } from "../lib/types";

jest.mock("../lib/supabase", () => ({
  adminProductService: {
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    getAll: jest.fn(),
    getById: jest.fn(),
  },
}));

const mockedProductService =
  adminProductService as jest.Mocked<typeof adminProductService>;
const app = createApp();
const product: Product & { categories: { id: string; name: string } | null } = {
  id: "p1",
  category_id: null,
  name: "Coxinha",
  description: null,
  price: 8.5,
  image_url: null,
  available: true,
  display_order: 1,
  categories: null,
};

function cookieFor(role: "super_admin" | "editor" | "viewer") {
  const token = AuthService.generateToken({
    userId: "u1",
    email: "admin@teste.com",
    role,
  });
  return `auth-token=${token}`;
}

describe("mutations on /api/products", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedProductService.getById.mockResolvedValue(product);
    mockedProductService.create.mockResolvedValue(product);
    mockedProductService.update.mockResolvedValue(product);
    mockedProductService.delete.mockResolvedValue(undefined);
  });

  describe("GET /api/products/:id", () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it("retorna o produto solicitado para usuário autenticado", async () => {
      mockedProductService.getById.mockResolvedValue(product);

      const res = await request(app)
        .get("/api/products/p1")
        .set("Cookie", cookieFor("viewer"));

      expect(res.status).toBe(200);
      expect(res.body).toEqual(product);
      expect(mockedProductService.getById).toHaveBeenCalledWith("p1");
    });

    it("retorna 404 quando o produto não existe", async () => {
      mockedProductService.getById.mockResolvedValue(null);

      const res = await request(app)
        .get("/api/products/missing")
        .set("Cookie", cookieFor("editor"));

      expect(res.status).toBe(404);
      expect(mockedProductService.getById).toHaveBeenCalledWith("missing");
    });
  });

  it("nega a criação para viewer", async () => {
    const res = await request(app)
      .post("/api/products")
      .set("Cookie", cookieFor("viewer"))
      .send(product);

    expect(res.status).toBe(403);
    expect(mockedProductService.create).not.toHaveBeenCalled();
  });

  it("permite a criação para editor", async () => {
    const res = await request(app)
      .post("/api/products")
      .set("Cookie", cookieFor("editor"))
      .send(product);

    expect(res.status).toBe(201);
    expect(mockedProductService.create).toHaveBeenCalledWith(product);
  });

  it("nega a edição para viewer", async () => {
    const res = await request(app)
      .patch("/api/products/p1")
      .set("Cookie", cookieFor("viewer"))
      .send({ name: "Novo nome" });

    expect(res.status).toBe(403);
    expect(mockedProductService.update).not.toHaveBeenCalled();
  });

  it("permite a edição para editor", async () => {
    const res = await request(app)
      .patch("/api/products/p1")
      .set("Cookie", cookieFor("editor"))
      .send({ name: "Novo nome" });

    expect(res.status).toBe(200);
    expect(mockedProductService.update).toHaveBeenCalledWith("p1", {
      name: "Novo nome",
    });
  });

  it("nega a exclusão para viewer", async () => {
    const res = await request(app)
      .delete("/api/products/p1")
      .set("Cookie", cookieFor("viewer"));

    expect(res.status).toBe(403);
    expect(mockedProductService.delete).not.toHaveBeenCalled();
  });

  it("permite a exclusão para editor", async () => {
    const res = await request(app)
      .delete("/api/products/p1")
      .set("Cookie", cookieFor("editor"));

    expect(res.status).toBe(200);
    expect(mockedProductService.delete).toHaveBeenCalledWith("p1");
  });
});
