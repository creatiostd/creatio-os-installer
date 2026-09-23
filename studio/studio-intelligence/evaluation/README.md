# Agency Evaluation Workspace

Área canônica dos artefatos de avaliação da agência.

- `golden-tasks/`: casos sintéticos e controlados que exercitam um serviço;
- `benchmarks/`: definições de suites e comparações repetíveis;
- `calibration/`: registros de calibração e análise de discordância;
- `human-review/`: pacotes de inspeção dos Golden Tasks para decisão humana;
- `results/`: formato e documentação de resultados; resultados de execução não
  devem ser promovidos automaticamente a conhecimento canônico.

O preflight operacional em `src/product-operations/agencyCalibration.js` é
somente leitura. Ele verifica se uma suite está `BLOCKED`,
`READY_TO_CALIBRATE` ou `READY_TO_PROMOTE`, sem alterar registros ou perfis.

Contratos vivem em `../contracts/` e índices em `../registry/`. Esta separação
mantém regras e identidades estáveis enquanto os casos evoluem.

Um Golden Task em estado `drafted` serve para desenvolvimento estrutural. Ele
não comprova qualidade, não calibra um grader e não autoriza um Service como
quality-certified.
