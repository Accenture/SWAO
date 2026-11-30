```
// =======================================================================
//
//                          S  W  A  O
//
//     Sovereign Workload Assessment and Onboarding
//     LLM Gateway Configurations
//
//     Community Edition  -  Apache 2.0
//
//     Website       :  https://accenture.github.io/SWAO/
//     Source Code   :  https://github.com/Accenture/SWAO
//
// =======================================================================
```

# SWAO LLM Gateway Configurations

Pre-built gateway configuration files for connecting SWAO to LLM providers.

Each YAML file defines how SWAO communicates with a specific LLM provider or
gateway, including endpoint, model selection, and any sovereign-specific settings.

## Download

Browse and download configurations from GitHub:
**https://github.com/Accenture/SWAO/tree/main/llm-gateway**

## Available configurations

| File | Provider |
|---|---|
| `anthropic.yaml` | Anthropic Claude (API) |
| `bedrock.yaml` | Amazon Bedrock Gateway |
| `ollama.yaml` | Ollama (self-hosted, local models) |
| `open-llm.yaml` | Remote OpenAI-compatible endpoint (generic) |
| `openai.yaml` | OpenAI (API) |
| `openrouter.yaml` | OpenRouter (multi-provider proxy) |
| `stackit-ai-model-serving.yaml` | STACKIT AI Model Serving (OpenAI-compatible, region eu01) |
| `vllm-generic.yaml` | vLLM (self-hosted, generic endpoint) |
| `_template.yaml` | Template for custom gateway configurations |

Connectors for an organisation's internal GenAI platform are not published
here. Start from `_template.yaml`; for platforms that issue short-lived tokens
(for example ADFS or OIDC), name the token in `auth.env_var` and refresh it
before each session.

## Usage

Copy the relevant YAML file into your workspace and reference it in your
`.swao.yml` configuration under the `llm.gateway` key. For example:

```yaml
llm:
  gateway: ./llm-gateway/anthropic.yaml
```

See the [LLM Assessment documentation](/llm-assessment) for full configuration options.

## Licence

Apache-2.0. See [LICENSE](../LICENSE).
