---
title: SWAO Orbit (simulation)
description: SWAO Orbit shows enterprise architecture generated from SWAO assessment results. An interactive simulation to collect feedback for 2027.
---

<script setup>
import { ref } from 'vue'
// Browsers block autoplay with sound; the button gives the user gesture that unmutes at 50 % volume.
const player = ref(null)
const muted = ref(true)
function soundOn() {
  const w = player.value && player.value.contentWindow
  if (!w) return
  const send = (func, args = []) => w.postMessage(JSON.stringify({ event: 'command', func, args }), 'https://www.youtube-nocookie.com')
  send('unMute'); send('setVolume', [50]); send('playVideo')
  muted.value = false
}
</script>

# SWAO Orbit (simulation)

SWAO Orbit shows how SWAO could present its assessment results as navigable enterprise architecture:
application, data, network, platform and compliance architecture, all generated from the data SWAO
already collects. No hand-drawn diagrams, no separate repository to maintain.

::: warning A simulation, not a feature
Orbit is a Wizard of Oz simulation: hand-built and clickable, driven by real assessment data of the SWAO
reference workspace. It shows a possible development for 2027 to collect feedback. It is not part of
the released SWAO editions and not a product commitment or roadmap.
:::

<div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:8px;margin:16px 0">
<iframe ref="player" src="https://www.youtube-nocookie.com/embed/Z9x_pA57cpU?start=13&autoplay=1&mute=1&rel=0&enablejsapi=1" title="SWAO Orbit walkthrough" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0" allow="autoplay; accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
<button v-if="muted" @click="soundOn" style="position:absolute;left:16px;bottom:56px;padding:10px 18px;border-radius:999px;border:2px solid #c77dff;background:rgba(26,11,58,.85);color:#fff;font-weight:600;font-size:15px;cursor:pointer;box-shadow:0 0 16px rgba(161,0,255,.6)">&#128264; Sound on (50%)</button>
</div>

*SWAO Orbit walkthrough (English). Also on [YouTube](https://www.youtube.com/watch?v=Z9x_pA57cpU).*

## Open the simulation

[![SWAO Orbit main view: the multi-cloud estate with public cloud platforms, private data centre, hosting providers and the application portfolio in five migration waves](/home/swao-orbit-dashboard.png)](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/swao-orbit.html)
*Click the image to open the simulation: the Orbit multi-cloud estate, the entry view of the guided tour.*

[Open SWAO Orbit](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/swao-orbit.html)

Start the **guided tour** in the toolbar. It walks in 27 steps along two routes from the multi-cloud
estate down to the code:

- **SWAO assessing itself:** from the STACKIT platform to the landing zone, the SWAO server, the
  components of its single binary and its packages.
- **Sovereign Health:** a demo health platform, from the AWS platform through the landing zone, where
  the assessed target fit rates AWS as sovereignty blocked and STACKIT and OTC as ready, down to the
  line of configuration that sends health data to a US AI service.

Prefer to watch? The walkthrough is available in English and German on the
[SWAO YouTube channel](https://www.youtube.com/@SWAO-Tool).

The simulation is one self-contained HTML file. To use it offline, download
[swao-orbit.html](https://github.com/Accenture/SWAO/blob/main/examples/publications/swao-orbit.html)
(use "Download raw file") and open it in a browser. Links to the underlying SWAO reports point to a
local reference workspace and do not open from the web version.

## What Orbit shows

| Concept | What it does | Benefit |
|---|---|---|
| Three pillars, one model | Hybrid multi-cloud architecture (estate, platform, platform landing zone, application landing zone, workload, component), data architecture (D1 data landscape to D5 physical model) and compliance architecture (C1 regime landscape to C5 evidence), connected by cross-links | One architecture instead of three disconnected documents |
| From the estate to a line of code | Drill down from the multi-cloud estate to the configuration line that causes a finding | Every box is backed by evidence |
| Findings live where they were assessed | Each finding appears only on the level where it was assessed; roll-ups go to the context panel | Readable overviews, even with hundreds of critical items |
| As-Is and To-Be | Switch between current and target architecture, with two targets and the assessed target fit | Migration and sovereignty decisions on the same map |
| Compliance you can argue with | Control map coloured by outcome, assurance case in Goal Structuring Notation, W3C PROV evidence chain | One fix often closes several obligations, for example KRITIS, GDPR, DORA and BSI Grundschutz++ |
| Data architecture on standards | Information types (NIST SP 800-60, TOGAF, DAMA-DMBOK); sensitivity per ISO/IEC 27001, GDPR and BSI-Standard 200-2; cloud data categories per ISO/IEC 19944-1 | Data protection and data residency questions answered across all applications |
| Stakeholder lens | The nine roles of the SWAO stakeholder challenge see the same diagram with their own findings and questions | Prepares each stakeholder conversation |
| Your notation | Presets for SWAO neutral, C4, ArchiMate and TOGAF on the same evidence | Architects keep their method |

## Sovereign by design

Orbit is generated locally from local assessment results. The simulation is a single HTML file without
external dependencies: it opens offline and sends no data anywhere, the same rule as every other SWAO
publication.

## Tell us what you think

Your feedback decides what happens next. We would like to know:

1. Would a generated cloud, data and compliance architecture help your organisation? For which decision:
   migration planning, sovereignty review, audit, architecture board?
2. Which pillar matters most to you: multi-cloud, data or compliance?
3. Which notation do you work in: ArchiMate, TOGAF, C4, your own?
4. What is missing? For example a development / test / production matrix, audit document generation,
   draw.io or SVG export, animated migration movements.

Write to **swao-tool@accenture.com** or open a discussion on
[GitHub](https://github.com/Accenture/SWAO).

The assessments behind Orbit are available today in the free Community Edition: see
[Quick start](/quick-start).
