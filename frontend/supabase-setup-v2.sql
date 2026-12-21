-- DESCONTINUADO: não execute este arquivo.
--
-- A versão anterior removia a tabela products com DROP TABLE ... CASCADE,
-- o que podia apagar dados e objetos dependentes. Use o script não
-- destrutivo em database/schema.sql, na raiz do repositório.
--
-- Este bloco interrompe a execução caso alguém tente rodar o arquivo
-- antigo por engano.
do $$
begin
  raise exception 'Script descontinuado e bloqueado. Use database/schema.sql.';
end;
$$;
