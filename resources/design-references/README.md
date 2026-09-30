# Design References

Pacote versionado de referências visuais, protótipos e regras de design da Creatio Studio.

## Fluxo
1. Criar `refs/REF-NNN-<slug>/` com o arquivo (png/jpg/pdf) e um `ref.yaml` (copiar de `refs/_TEMPLATE.ref.yaml`).
2. Claude lê a referência e propõe tokens e regras em `rules/design-rules.yaml`, com `status: proposed`.
3. Humano revisa e aprova (`status: approved`). Só regras aprovadas são normativas.
4. Toda regra cita as REF-ids que a justificam (`sources`).

## Pesos
- `primordial`: define o padrão; violar exige justificativa.
- `apoio`: inspiração complementar.
- `contraexemplo`: o que evitar.

## Diretórios
- `refs/`: referências visuais + manifestos.
- `prototypes/`: protótipos (HTML, exports, links Figma).
- `rules/design-rules.yaml`: regras canônicas. `rules/tips.md`: dicas não normativas.
