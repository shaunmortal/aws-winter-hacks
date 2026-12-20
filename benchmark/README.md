# 📈 Is the problem real, and does Wayfinder help?

Every number here can be checked: it has a source, or a script in this folder that prints it. What is simulated is called simulated. Measured on 20 December 2026.

## 📰 1. The problem, from published sources

| What was found | Where | Source |
| --- | --- | --- |
| 41 % of 336 first-time outpatients said they took more than 10 minutes to reach their destination, and 70 % had been helped by staff or volunteers | Gandhi Medical College, Bhopal, exit interviews, 2026 | [Int J Community Med Public Health](https://www.ijcmph.com/index.php/ijcmph/article/view/15904) |
| After new signs in three languages went up, 91 % still said they were lost at first, and 31 % had to call others to guide them | Public teaching hospital with 960 beds, Eastern India, 2024 | [Cureus](https://pmc.ncbi.nlm.nih.gov/articles/PMC11345034/) |
| Patients often need 15 to 20 minutes to reach a room one or two minutes away. The slip is written in one building, many rooms are in others, and the inquiry counter has no regular staff | Civil Hospital, Narnaul, November 2026 | [Amar Ujala](https://www.amarujala.com/haryana/mahendragarh-narnaul/no-staff-at-the-inquiry-counter-patients-left-wandering-in-the-hospital-narnol-news-c-196-1-nnl1005-148235-2026-11-29) |
| Patients wandered for 15 to 20 minutes, because their slips still showed old room numbers | Civil Hospital, Rohtak, December 2026 | [Amar Ujala](https://www.amarujala.com/video/haryana/rohtak/video-in-rohtak-the-existing-system-is-being-tampered-with-for-the-sake-of-future-facilities-leaving-patients-to-wander-around-the-hospital-2026-12-10) |
| A 62-year-old patient needed around 25 minutes, and 5 to 6 people, to find back to her own room | Large eye hospital, New Delhi, 2022 | [CHI 2022](https://discovery.ucl.ac.uk/10152533/1/A%20Case%20Study%20on%20Improving%20Accessibility%20of%20Healthcare%20Care%20Facility%20in%20Low-resource%20Settings.pdf) |
| A pregnant woman had looked for the maternity ward for 15 minutes, on floors with hardly any signs | GMCH Nagpur, during building work, 2025 | [The Hitavada](https://www.thehitavada.com/Encyc/2025/7/17/Lost-in-GMCH-Patients-struggle-to-navigate-amid-ongoing-revamp.html) |
| Many patients lose the way to the test building and go home untested | Community Health Centre, Kotkhawda, Rajasthan, December 2026 | [Rajasthan Patrika](https://www.patrika.com/bassi-news/bassi-chc-diagnostic-building-underused-prt-21119929) |
| More than 4 of 13 lifts in one block closed, 12 of them a week before | Hamidia Hospital, Bhopal, 2024 | [The Pioneer](http://web.archive.org/web/20250319060652/https://www.dailypioneer.com/2024/state-editions/more-than-four-lifts-in-hamidia-hospital-non-functional.html) |
| 13 lifts were not working at the same time | PGIMER Chandigarh, 2025 | [The Tribune](https://www.tribuneindia.com/news/chandigarh/lifts-shutdown-admns-apathy-leaves-patients-feeling-trapped-at-pgi) |
| The only running lift broke. Two others were switched on later, but nobody knew, and families pushed stretchers up the ramp | District Hospital, Vidisha, 2020 | [Patrika](https://www.patrika.com/vidisha-news/hospital-lift-spoiled-patient-and-family-upset-5613997/) |
| Hundreds of patients slept outside hospitals in a cold wave of 4.6 °C; the 750 shelter beds at AIIMS were full | New Delhi, January 2026 | [Delhi High Court](https://www.scconline.com/blog/post/2026/01/13/delhi-hc-suo-motu-cognizance-patients-kin-sleep-outside-hospitals/), [PTI](https://www.etvbharat.com/en/bharat/delhi-high-court-directs-dusib-to-prepare-contingency-plans-to-protect-patients-kin-from-harsh-weather-enn26012706081) |

The two surveys are self-reported, each from one hospital, and their tables have oddities in the counts. We use them as signs of a problem, not as exact measurements. The minutes from Narnaul and Rohtak are the words of reporters, and those from Delhi and Nagpur of one patient each. The lift figures come from newspapers.

Large hospitals see the problem too. AIIMS New Delhi ordered a navigation system in 2023, since getting lost ["could lead to delays in patient treatment"](https://medicaldialogues.in/news/health/hospital-diagnostics/delhi-aiims-to-launch-indoor-navigation-system-for-patients-110237), and has [an app with Bluetooth beacons](https://newskarnataka.com/india/aiims-delhi-launches-disha-app-to-help-patients-navigate-hospital-campus/16092025/) since 2025. PGIMER Chandigarh [tested one](https://medicaldialogues.in/news/health/hospital-diagnostics/pgi-chandigarh-to-launch-margdarshan-app-to-ease-patient-navigation-166985) in March 2026, and AIIMS Bhopal [planned one](https://www.etvbharat.com/hi/state/bhopal-aiims-become-first-govt-hospital-in-country-where-artificial-intelligence-guide-patients-relatives-to-right-department-madhya-pradesh-news-mps26022102909) with QR codes at 66 places. Wayfinder needs no beacons, so a smaller hospital could have it as well.

We looked for cases where somebody died because the way was not found, and found none that a source proves. We do not claim it.

We found no study that measured an indoor navigation app against signs with real patients in India. So we started our own small test.

## 👥 2. A test with real people

**Take part, about 3 minutes:** `/trial.html` · **Results so far:** `/trial.html?results`

Everybody looks for two rooms in the same 3D hospital, once with the signs on the walls alone and once with Wayfinder. Time and metres are measured by the page.

- Which way comes first, and which room belongs to it, is drawn by lot, so practice or an easier room cannot favour the app.
- Both walks have the same speed, buttons, slip and clock, and turns have to be equally exact, so the app cannot cut a corner. Before the first one everybody practises.
- With the signs alone, the walk ends as soon as somebody stands in front of the right door, even if they have not noticed it. That favours the signs.
- Somebody who gives up counts with the full 5 minutes.
- Results are shown from 5 people on. No name or number is asked.

Limits: friends on a screen are not patients in a hospital. Nobody can ask a guard for the way, which most people do in real life. Nothing stops a person from taking part twice, or from sending made-up results to the open address.

## 💬 3. Does it understand patients?

`node benchmark/search.js`: 120 sentences in Hindi with dialects, Hinglish and English, such as "जे आग से जर जाला, ओकरा के जहाँ भरती रखल जाला, ऊ वार्ड कहाँ बा?".

| Method | Right | Sent to a wrong room |
| --- | --- | --- |
| A room name found word for word | 7.5 % | 0 % |
| Phone without internet | 17.5 % | 0 % |
| Wayfinder with AI | **99.2 %** (119 of 120) | **0 %** |

Nine sentences ask for something the hospital does not have, such as a vet or an ATM; there the right answer is "not here". All nine emergencies were sent to Emergency by the AI.

The first run showed a real danger: without internet, the app guessed and sent **56 %** of these sentences to a wrong room, a snake bite included. Now it only goes when at least half of the words that matter speak for a place. Otherwise it shows a list to pick from, which has the right room for 66 % of the sentences. The words for emergencies and some words for places (everyday ones and short forms from slips, such as USG and CBC) were added after that run, so the numbers of the phone are no blind result. The AI was asked once, before those words were added.

Limits: an AI wrote the sentences, knowing the names of the departments but not the app's word lists, and a second one agreed with the right answers without seeing them (one sentence was narrowed). Claude answered; with Amazon Bedrock the number can differ. Real patients will say things nobody thought of.

## 📡 4. Does the guidance hold with the sensors of a cheap phone?

`node benchmark/guidance.js`: 880 **simulated** walks, 89 km, through the app's real guidance code. The phone misses 3 % of the steps, counts 1 % twice, its compass shakes by 8° and drifts, and people's strides differ by 10 %.

| | First run | Now |
| --- | --- | --- |
| Walks that end at the right door | 82.3 % | **99.1 %** |
| Wrong turns noticed | not comparable | 75 of 75, after 1.4 m (median) |
| Wrong alarms | 5.3 per km | 1.3 per km |
| Distance between the app and the person | 1.5 m (median) | 1.3 m (median), 11.1 m for the worst twentieth |

The first run showed what went wrong: people with long or short strides were lost at the first corner. The app now learns somebody's stride there. The simulation got better as well: at first it did not plan a new way after an alarm, as the app does, so not all of the gain comes from the app.

Limits: the sensor errors are our guesses, not measurements. Somebody who walks straight past a corner after a long corridor hears it late, after about 11 m, because the app first takes it for short steps.

## 💰 5. How much do the routes save?

`node benchmark/routes.js`: every trip between the 45 named places, calculated exactly. The comparison is somebody who knows the whole hospital by heart, but not that a lift is closed.

- **A closed lift or stairs:** knowing it early helps in 55 % of the cases and saves 13 m (median), 49 m at most. For somebody who cannot climb stairs: 64 %, 30 m, 60 m at most. This is small, and we do not claim more. The larger loss, not knowing where to go at all, is what the test with real people measures.
- **The warm way:** almost half of all trips lead through the open. For 92 % of those there is a warmer way: 0 m instead of 25 m in the cold, for 46 m more walking (medians).
