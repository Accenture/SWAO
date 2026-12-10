# Runbook: LLM-Provider wechseln (Anthropic <-> Ollama)

**Gilt für:** SWAO v0.0.1+  
**SPEC-Kriterium:** SC-24: mindestens ein Wechsel des LLM-Providers durchgängig vorgeführt  
**Zugehörige Issues:** #0117 (OllamaLlmProvider), #0118 (Credential Store), #0126 (dieses Runbook)

---

## Überblick

SWAO leitet alle LLM-Aufrufe über eine einzige Factory-Funktion (`createLlmProvider()` in
`@swao/module-llm-providers`, `src/factory.ts`). Der aktive Provider wird über die Umgebungsvariable
`SWAO_LLM_PROVIDER` gewählt. Ein Wechsel braucht keine Codeänderung, nur eine geänderte Variable und die
Einrichtung der Zugangsdaten.

Unterstützte Provider:

| Wert | Provider | Benötigt |
|---|---|---|
| `anthropic` | Anthropic Claude API | `SWAO_CREDENTIAL_ANTHROPIC_API_KEY` |
| `openai` | OpenAI API | `SWAO_CREDENTIAL_OPENAI_API_KEY` |
| `ollama` | Lokale Ollama-Instanz | Ollama läuft auf `localhost:11434` |
| `open-llm-provider` | Beliebiger OpenAI-kompatibler Endpunkt (vLLM, LiteLLM usw.) | `baseUrl` und `model` in `.swao.yml`; Token im Credential Store unter `open-llm-api-key-{env}` |

> **Kein `stub`-Provider.** Der `StubLlmProvider` wurde in #0473 entfernt (und die verwaiste Klasse in #0601
> vollständig gelöscht). Es gibt keinen Standard-Provider: Ein nicht gesetztes `SWAO_LLM_PROVIDER` ohne
> Provider-Block in `.swao.yml` ist ein Fehler. Für Offline- und CI-Läufe verwenden Sie das Abspielen von
> Kassetten (`LlmCacheLayer` mit eingecheckten Fixture-Kassetten) oder in Tests `FixedLlmProvider`, keinen
> Stub-Provider.

---

## Routing der Factory

`createLlmProvider()` liest `process.env['SWAO_LLM_PROVIDER']` zum Zeitpunkt des Aufrufs:

```
SWAO_LLM_PROVIDER=anthropic          -->  AnthropicLlmProvider
SWAO_LLM_PROVIDER=openai             -->  OpenAiLlmProvider
SWAO_LLM_PROVIDER=ollama             -->  OllamaLlmProvider
SWAO_LLM_PROVIDER=open-llm-provider  -->  OpenLlmProvider (requires baseUrl in .swao.yml)
SWAO_LLM_PROVIDER=stub               -->  throws (stub removed, #0473)
(unset, no config)                    -->  throws (no provider configured)
```

Für deterministische Offline-Läufe zeichnen Sie Kassetten auf und spielen sie über `LlmCacheLayer` ab; die
mitgelieferten Pass-Fixtures unter `src/passes/fixtures/llm-stubs/<app_id>/` nutzt die Testsuite, kein
Stub-Provider zur Laufzeit.

---

## Provider einrichten

### Anthropic

1. Einen Anthropic-API-Schlüssel unter `console.anthropic.com` beschaffen.
2. Im Credential Store speichern:

```bash
swao credential set anthropic-api-key <your-key>
```

3. Prüfen, dass er gespeichert ist:

```bash
swao credential get anthropic-api-key
```

4. Provider setzen:

```bash
export SWAO_LLM_PROVIDER=anthropic
```

5. Prüfen:

```bash
swao assess --app sovereign-health --passes synth
```

### Ollama

1. Ollama von `ollama.com` installieren.
2. Ein unterstütztes Modell laden:

```bash
ollama pull llama3.2
```

3. Prüfen, dass das Modell verfügbar ist:

```bash
ollama list
```

4. Den Ollama-Server starten (falls er nicht schon als Dienst läuft):

```bash
ollama serve
```

5. Prüfen, dass er erreichbar ist:

```bash
curl http://localhost:11434/api/tags
```

6. Provider setzen:

```bash
export SWAO_LLM_PROVIDER=ollama
```

7. Prüfen:

```bash
swao assess --app sovereign-health --passes synth
```

### Open LLM Provider (Design 082 Abschnitt 4)

Für jeden OpenAI-kompatiblen Endpunkt (vLLM, LiteLLM, KI-Plattformen von Unternehmen).

1. Den Provider-Block in `.swao.yml` eintragen (kein Token in der Datei):

```yaml
providers:
  llm:
    primary:
      type: open-llm-provider
      baseUrl: https://your-llm.example.com
      model: YourModel-Name
      temperature: 0
```

2. Das Bearer-Token im Credential Store speichern:

```bash
# Key name: open-llm-api-key-{env} where env = SWAO_LLM_ENV | prod
swao credential set open-llm-api-key-prod <your-bearer-token>
```

3. Prüfen:

```bash
swao assess --app sovereign-health --passes synth
```

**Konfiguration mit mehreren Umgebungen** (dev/preprod/prod in einer Datei):

```yaml
providers:
  llm:
    activeEnv: dev
    environments:
      dev:
        type: open-llm-provider
        baseUrl: https://dev.your-llm.example.com
        model: DevModel
      prod:
        type: open-llm-provider
        baseUrl: https://your-llm.example.com
        model: ProdModel
```

Die aktive Umgebung wechseln Sie zur Laufzeit:

```bash
SWAO_LLM_ENV=prod swao assess --app sovereign-health
```

---

## Wechsel: Anthropic -> Ollama

```bash
# 1. Stop any in-progress assessment
# 2. Switch provider
export SWAO_LLM_PROVIDER=ollama

# 3. Confirm Ollama is running
curl -s http://localhost:11434/api/tags | node -e "process.stdin.resume(); process.stdin.on('data', d => console.log('Ollama OK:', JSON.parse(d).models.length, 'model(s)'))"

# 4. Run a single-pass assessment to confirm routing
swao assess --app sovereign-health --passes synth

# 5. Check the provider recorded in the run manifest of the latest run
#    (llm.provider, llm.model) in apps/sovereign-health/wsp/runs/<run>/run-manifest.json
```

## Wechsel: Ollama -> Anthropic

```bash
# 1. Confirm credential is present
swao credential get anthropic-api-key

# 2. Switch provider
export SWAO_LLM_PROVIDER=anthropic

# 3. Run a single-pass assessment
swao assess --app sovereign-health --passes synth

# 4. Check the provider recorded in the run manifest
#    (llm.provider, llm.model) in apps/sovereign-health/wsp/runs/<run>/run-manifest.json
```

---

## Herkunft des Providers im Run-Manifest

Jeder Bewertungslauf hält das verwendete LLM im Block `llm` von `apps/<app_id>/wsp/runs/<run>/run-manifest.json`
fest: `provider`, `model`, Token-Zahlen, Kosten und Zahl der Aufrufe, und bei einem Gateway-Connector den Block
`gateway` mit `connector_id`, `connector_sha256`, `connector_origin` (`workspace` oder `bundled`), `protocol` und
`base_url` (`@swao/core`, `src/run-manifest.ts`).

---

## Automatische Prüfung

Führen Sie `scripts/validate-llm-swap.sh` aus, um alle konfigurierten Provider zu prüfen:

```bash
bash scripts/validate-llm-swap.sh
```

- Prüft Anthropic nur, wenn `SWAO_CREDENTIAL_ANTHROPIC_API_KEY` gesetzt ist.
- Prüft Ollama nur, wenn `localhost:11434` erreichbar ist.
- Endet mit 0, wenn alle konfigurierten Provider bestehen, und mit 1 bei einem Fehler.

> Hinweis: `scripts/validate-llm-swap.sh`, `scripts/demo.sh` und `scripts/demo-docker.sh` übergeben noch das Flag
> `--llm-stub`, das das aktuelle `swao assess` nicht mehr kennt (der Stub wurde in #0473 entfernt). Diese Skripte
> müssen auf das Abspielen von Kassetten umgestellt werden; das wird separat verfolgt, nicht in #0601.

---

## Timeouts, Wiederholungen und Parallelität (#3284)

Alle Provider nutzen dieselbe Request-Regel: 6 Versuche pro Aufruf (Wartezeiten 3,
6, 12, 24, 48 s), Wiederholung bei 408, 429 und 5xx, ein Idle-Timeout pro Versuch
und ein Concurrency-Limit auf Provider-Ebene.

| Einstellung | Standard | Hinweise |
|---|---|---|
| `SWAO_LLM_IDLE_TIMEOUT_MS` | `120000` | Idle-Timeout pro Versuch (Warten auf Header und Lücken zwischen Body-Daten). `SWAO_ANTHROPIC_IDLE_TIMEOUT_MS` bleibt als Alias erhalten. Aufrufe ohne Streaming warten mindestens 300 s auf die Header. |
| `providers.llm.max_concurrency` (`.swao.yml`) | `4` | Gleichzeitig offene LLM-Requests pro Endpunkt, gemeinsam für alle Passes. Ein Gateway-Connector kann `max_concurrency` setzen; der Wert aus `.swao.yml` hat Vorrang. |

Jeder Versuch, jede Wartezeit, jeder Timeout, jede Wiederholung, jeder HTTP-Fehler
und jedes Ergebnis wird als `provider.llm.<provider>.*` protokolliert. Siehe
[Referenz der Log-Ereignisse](/de/runbooks/log-events).

---

## Fehlerbehebung

| Symptom | Wahrscheinliche Ursache | Behebung |
|---|---|---|
| `credential not found: anthropic-api-key` | Schlüssel nicht gespeichert | `swao credential set anthropic-api-key <key>` |
| `connect ECONNREFUSED 127.0.0.1:11434` | Ollama läuft nicht | `ollama serve` |
| `model not found` | Modell nicht geladen | `ollama pull llama3.2` |
| `401 Unauthorized` | Ungültiger Anthropic-Schlüssel | `swao credential set` mit dem richtigen Schlüssel erneut ausführen |
| `429 Too Many Requests` | Ratenlimit von Anthropic | Warten oder für die Entwicklung zu Ollama wechseln |
| `No LLM provider configured` | `SWAO_LLM_PROVIDER` nicht exportiert und kein Provider-Block in `.swao.yml` | `export SWAO_LLM_PROVIDER=anthropic` (nicht nur `set`) oder `providers.llm.primary.type` setzen |
| `Unknown LLM provider 'stub'` | Veraltete Konfiguration oder ein Skript mit dem entfernten Stub | `anthropic`/`openai`/`ollama` verwenden oder für Offline-Läufe Kassetten abspielen (#0473) |
