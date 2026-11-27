# Concept and storyboard

A cinematic deck is a short film the speaker narrates. The quality comes from the idea per scene,
not from effects. Plan the film before writing code.

## 1. Find the spine
- One sentence the audience should leave with ("작은 차이는 복리로 쌓인다").
- One visual vocabulary for the whole talk, chosen from the subject (growth → curves that leave the frame;
  scale → zooming through orders of magnitude; risk → a tiny angle that becomes a huge miss; time → a calendar
  or clock that deforms). Every scene is a variation on it — that is what makes it feel authored.
- 5–10 scenes for 10–20 minutes. Each scene = one claim + one physical metaphor + 2–4 beats.

## 2. Scene = claim + metaphor + beats
| part | rule | example |
|---|---|---|
| claim | one full sentence, the thing the speaker says | "매일 1%는 1년이면 37.8배다" |
| metaphor | a physical thing that makes the claim felt, not a chart of it | the sun rising while a number counts up |
| beats | each click reveals one new thing; the last beat is the payoff | ① pre-dawn + "하루 1%" ② sunrise + count to 37.8 ③ the mirror case 0.03 |
Good metaphors are concrete, scalable and surprising: a chart that keeps growing until it leaves the slide;
rice on a chessboard; a crowd that starts as one person; a tide line rising up a wall of dates; two paths that
start 1° apart and end continents apart. Data scenes still need a metaphor: bars become buildings, a ratio
becomes a lens, a share becomes the lit part of a city at night. Invent the metaphor from the user's subject —
do not reuse another deck's scenes.

Choose the technique from the metaphor (see `recipes.md`): landscape/sky/sea → full-screen shader;
objects in space → raymarched SDF; many countable things / data → instanced boxes; crowds, dust, galaxies,
"a million of them" → GPU points; documents, templates, typography → flat 2D in `draw()`; real places/people the
user supplies → photo textures with slow camera moves.

## 3. Deck devices (pick 1–3, they make it memorable)
- **The boring opener**: start with a deliberately ordinary office template (system font, bullet agenda, a timid
  chart). Read it flatly. Then let the template break — the chart bends, the slide burns, the cursor fixes it.
- **Callback ending**: return to the opener's template at the end ("질문 있으신가요?") so the room thinks it is
  over — then one last small change lands the message (the footer line bends upward; the slide tilts 1°).
- **Running gag in the HUD**: page numbers that follow the theme (doubling 1, 2, 4, 8…; Fibonacci; ×10).
- **Let it run**: one scene where the speaker stops talking and the visual finishes the argument.
- **Live number**: a counter that keeps running while the speaker talks ("이 장면이 열린 뒤로…").
- **Touch**: one interactive moment for Q&A (drag a split line between two worlds; move a light).
- **Honest labels**: small "예시" / "illustration" on modelled or imagined visuals — credibility is part of the drama.

## 4. Transitions carry meaning
`burn` = the old format dies · `iris` = look closer / enter a world · `zoom` = go deeper / scale jump ·
`dip` (black/white) = time passes, a reset · `wipe` = the other side, comparison · `push` = sequence ·
`glitch` = the system snaps back · `fade` = quiet continuation. Use a non-fade transition at most every second or
third scene; most should be quiet.

## 5. Pacing
- Beat `dur` is how long the motion takes (1–12 s). Big reveals 4–9 s. Text alone 0.6–2 s.
- `delay` 0.3–2 s after a transition lets the eye settle before the first motion.
- Never more than ~12 words appearing at once. Numbers count up; they do not just appear.
- `hold` sets autoplay rhythm: 3 s normal, 5–8 s for the payoff beats.

## 6. Screen text
- Headlines are statements, 2–8 words, big (96–230 px). One supporting line (32–48 px). Nothing else.
- Korean display type: Deck Sans (Pretendard) weight 200–300 for elegant large lines, 650–800 for punchy
  numbers; tracking −0.02 to −0.03 for sizes above 100 px; leading 1.05–1.15 for multi-line titles.
- Legibility over images: place text where the scene is calm and dark (or light), add `shadow`, or darken that
  region in the shader. Check every frame in the snapshot at full size.
- Numbers: `tabular: true`, units in smaller type, thousands separators, exponents with `cd.fmt.sup`.

## 7. Speaker notes (one per beat)
- Spoken Korean, short sentences, what the speaker actually says.
- Stage directions in parentheses: "(말을 멈추세요.)", "(숫자가 다 올라갈 때까지 기다리세요.)", "(화면을 보세요.)".
- Sources and assumptions in the notes, so the presenter can answer: "출처: …, 2025", "0.02g/톨로 계산".
- If a visual is modelled or speculative, the note says so in plain words.

## 8. Storyboard message (send before building, wait for approval)
```
**스토리보드 — <제목>** (약 N분, 장면 M개)
한 문장: <spine>
시각 언어: <vocabulary> · 장치: <boring opener / callback / HUD 개그 …> · 룩: <grade 한 줄>

| # | id | 한 문장 메시지 | 시각 은유 | 비트(클릭) | 진입 전환 | 기법 | 시간 |
|---|---|---|---|---|---|---|---|
| 1 | cover | 복리를 지루하게 소개하는 척 | 평범한 오피스 템플릿, 직선 차트가 휘어 화면을 뚫고 나감 | ①표지 ②목차 ③차트가 휨 | fade | 2D | 1:00 |
| 2 | dawn | 매일 1%면 1년에 37.8배 | 바다 위 일출, 해가 뜨는 만큼 숫자가 오름 | ①새벽 ②일출+37.8 ③반대 0.03 | burn | 셰이더 | 1:30 |

확인할 숫자·출처: 1.01³⁶⁵ ≈ 37.78 (계산) · …
필요한 자료: (사진/로고가 있으면)
```
After approval, keep ids stable; they become the URL anchors and file names.

## 9. Reference deck
`examples/compound/` implements the example storyboard above with five scenes: boring template that breaks
(2D) → sunrise ocean with counters (shader) → rice-on-chessboard towers with shadows and 3D labels (instanced)
→ one point to a million-point galaxy (particles) → callback ending whose footer bends upward (2D).
Read the scene files to see the level of finish expected.
