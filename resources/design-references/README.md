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

## Decisões humanas registradas (2026-09-30)
- Hierarquia de conflito aprovada: princípios gerais (REF-006) > layout (REF-001..003) > estilo (REF-004/005). Estilo nunca supera legibilidade.
- Nível MAY = opcional: só se usa com justificativa de contexto.
- Imagens de IA: permitidas com curadoria e aprovação; banco de imagens também aceito (DR-039).
- DR-007 mantida como regra complementar.
- Paleta/fontes dos protótipos são apenas de teste, não identidade oficial.
- "Diagnóstico gratuito" (P5 v3) NÃO está confirmado como oferta; é texto de teste.
- Lote de aprovação (2026-09-30): 44 regras `approved`; DR-004 aprovada em seguida, sem teste dedicado (validar na próxima peça com quebra de malha). Total: 45 aprovadas.
