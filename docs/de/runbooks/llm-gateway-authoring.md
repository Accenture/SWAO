# Runbook: LLM-Gateway-Connector erstellen

Die LLM-Anbindung von SWAO ist dateibasiert: ein YAML-Connector pro Plattform. Dieses Runbook zeigt, wie Sie eine
beliebige LLM-Plattform ohne Codeänderung oder Neubau an SWAO anbinden.

## 1. Drei Schritte

1. `wsp/inputs/llm-gateway/_template.yaml` (angelegt von `swao init` / Setup) oder einen mitgelieferten Connector
   nach `wsp/inputs/llm-gateway/<ihre-id>.yaml` kopieren.
2. `id`, `name`, `protocol`, `base_url`, `auth` und `models.default` anpassen.
3. `swao setup` erneut ausführen (oder direkt `swao assess --llm <ihre-id>` verwenden). Der Connector wird
   automatisch erkannt; `swao health-check` bestätigt, dass er gültig ist.

## 2. Protokoll wählen

| Ihre Plattform spricht | Wert für `protocol` |
|---|---|
| OpenAI Chat Completions (`/v1/chat/completions`): vLLM, interne GenAI-Hubs, OpenRouter, LLMGateway, die meisten Aggregatoren | `openai-chat` |
| Anthropic Messages (`/v1/messages`) | `anthropic-messages` |
| Lokaler Ollama-Dienst | `ollama` |
| Amazon Bedrock (Bedrock Converse API über das AWS SDK) | `bedrock` |

## 3. Durchgerechnetes Beispiel: interner GenAI-Hub

Ein Unternehmens-Hub, der mehrere Modelle hinter einem OpenAI-kompatiblen Endpunkt anbietet, mit URLs je Umgebung:

```yaml
schema_version: "1.0"
connector:
  id: genai-hub
  name: Internal GenAI Hub
  protocol: openai-chat
  base_url: https://genai-hub.example.internal
  auth:
    credential_key: genai-hub-api-key       # stored via `swao credential`
    env_var: SWAO_GENAI_HUB_API_KEY         # fallback
  models:
    default: Mistral-Small-24B-Instruct
    catalogue:
      - id: Mistral-Small-24B-Instruct
      - id: Llama-3.3-70B-Instruct
  environments:
    prod: {}
    dev:
      base_url: https://genai-hub-dev.example.internal
  defaults:
    temperature: 0
  cost_per_token: { input_per_million: 0, output_per_million: 0 }
  sovereignty:
    data_residency: self-hosted
    zero_retention: true
```

Die Umgebung wählen Sie mit `SWAO_LLM_ENV=dev` oder `env:` in `.swao.yml`.

## 4. Aggregatoren (ein Schlüssel, viele Hersteller)

OpenRouter, ein selbst betriebenes LLMGateway oder jedes andere herstellerübergreifende Gateway ist einfach ein
Connector, dessen Katalog mehrere Hersteller umfasst. Der mitgelieferte Connector `openrouter` zeigt das Muster,
darunter:

- Die Live-Modellabfrage ist für jeden Connector aktiv: Öffnet sich eine Modellauswahl (Setup, LLM Assessment)
  oder läuft `swao llm models --connector <id>`, sendet SWAO ein GET mit dem Schlüssel des Connectors an die
  Listenroute des Protokolls (`/v1/models`; Anthropic `/v1/models`; Ollama `/api/tags`; Bedrock
  ListFoundationModels und ListInferenceProfiles), über dieselben Proxy- und TLS-Einstellungen wie die Aufrufe, mit
  5 Sekunden Zeitlimit. Die angebotenen Modelle werden mit `models.discovered_at` in Ihre Workspace-Kopie
  übernommen, Katalogeinträge, die die Plattform nicht mehr anbietet, werden als `served: false` markiert, und
  Preise werden übernommen, wo die Plattform sie veröffentlicht; mitgelieferte Connectoren werden nie verändert.
  `models.discovery_endpoint` setzt eine andere Route. Für eine Plattform ohne Netzverbindung nach außen oder ohne
  Listenroute setzen Sie `models.discovery: false`: SWAO sendet dann keine Listenabfrage, und der Katalog bleibt
  die einzige Quelle. `SWAO_LLM_DISCOVERY=off` in der Umgebung bewirkt dasselbe für jeden Connector auf dem
  Rechner. Nur für Batch gedachte IDs (OpenRouter `:batch`) werden nie aufgelistet: Die Chat-Route, die SWAO
  aufruft, bedient sie nicht. Der LLM-Schritt des Setups sendet einen Testaufruf an das gewählte Modell, bevor er
  es speichert (ohne gespeicherten Schlüssel übersprungen); `SWAO_LLM_MODEL_CHECK=off` schaltet diesen Test auf
  dem Rechner ab.
- `headers:` für statische Zuordnungs- oder Routing-Header.
- `request_overrides:` für Herstellererweiterungen wie `reasoning: {enabled: true}` (die reservierten Schlüssel
  model/messages/stream sind geschützt).

## 5. Connector auswählen

- `.swao.yml`: `providers.llm.primary: { connector: genai-hub, model: Llama-3.3-70B-Instruct }`
- CLI: `swao assess --app <app> --llm genai-hub:Llama-3.3-70B-Instruct`
- Umgebung: `SWAO_LLM_CONNECTOR=genai-hub`

Jeder Lauf hält Connector-ID, Datei-Hash und Modell in `run-manifest.json` (`llm.gateway`) fest, damit die Herkunft
nachvollziehbar bleibt.

## 6. Regeln und Sicherheit

- Legen Sie NIE Schlüsselmaterial in eine Connector-Datei. `auth` nennt, WO der Schlüssel liegt; SWAO lehnt Dateien
  mit geheimnisähnlichen Werten ab.
- Ältere Konfigurationen mit `type: anthropic|openai|ollama|open-llm-provider` funktionieren unverändert weiter; die
  Umstellung ist freiwillig.
- Souveränitätsangaben im Connector sind Fakten, keine Urteile: Sie fließen in die Eignungsprüfung der Anbieter im
  LLM-Benchmark ein.
