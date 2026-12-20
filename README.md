<div align="center">

# 🧭 Wayfinder

![Node.js](https://img.shields.io/badge/Node.js-24+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![AWS Lambda](https://img.shields.io/badge/AWS_Lambda-FF9900?style=for-the-badge&logo=awslambda&logoColor=white)
![API Gateway](https://img.shields.io/badge/API_Gateway-FF4F8B?style=for-the-badge&logo=amazonapigateway&logoColor=white)
![DynamoDB](https://img.shields.io/badge/DynamoDB-4053D6?style=for-the-badge&logo=amazondynamodb&logoColor=white)
![Polly](https://img.shields.io/badge/Amazon_Polly-232F3E?style=for-the-badge&logo=amazonaws&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-000000?style=for-the-badge&logo=threedotjs&logoColor=white)
![Claude](https://img.shields.io/badge/Claude-D97757?style=for-the-badge&logo=anthropic&logoColor=white)
![Winter Hacks](https://img.shields.io/badge/Winter_Hacks-2026-blueviolet?style=for-the-badge)

[![Demo video](https://img.shields.io/badge/▶_Watch_the_demo-YouTube-FF0000?style=for-the-badge&logo=youtube&logoColor=white)](https://youtu.be/6_X4fDrTCZ0)

</div>

Find your way inside a big hospital, by the shortest way or by the warm one, and around a lift that is out of order.

Built for Winter Hacks (WeMakeDevs × AWS Builder Center).

**Try it:** https://azpjn69hoa.execute-api.ap-south-1.amazonaws.com/?lang=en

(scroll to take the walk from the gate to the lab),
or
[straight to the app](https://azpjn69hoa.execute-api.ap-south-1.amazonaws.com/?app&lang=en). Both also speak Hindi.

On 20 December 2026 this runs on Lambda, API Gateway, DynamoDB, Polly and Parameter Store. Bedrock and Transcribe are built in but not yet open on our new AWS account, so Claude and the browser stand in for them (see [Deploy to AWS](#-deploy-to-aws)).

![The first page: the hospital gate on a foggy evening, with the line that leads inside](docs/landing.jpg)

![The map: the short way and the warm way to the pharmacy](docs/map.jpg)

## 📚 Contents

[🎬 Demo](#-demo-video) · [🧭 Problem](#-the-problem) · [📊 Does it help?](#-does-it-help) · [✨ What it does](#-what-it-does) · [📸 Screens](#-screens) · [🧩 How it is built](#-how-it-is-built) · [⚡ AWS](#-aws-service-by-service) · [🏃 Run it](#-run-it) · [🚀 Deploy](#-deploy-to-aws) · [🔀 Comparison](#-compared-with-other-open-source-projects) · [🚧 Limits](#-limits) · [🎨 Design](#-design) · [🤖 AI tools](#-ai-tools-used) · [👥 Team](#-team)

---

## 🎬 Demo video

[![The demo video on YouTube: Wayfinder, live on AWS](docs/demo-video.jpg)](https://youtu.be/6_X4fDrTCZ0)

**[Watch the demo on YouTube](https://youtu.be/6_X4fDrTCZ0)**, 2 minutes 57 seconds: the story behind it, the app in use, where each AWS service works, and what we measured.

## 🧭 The problem

In a large public hospital people walk from desk to desk with a slip in their hand. The signs are many, the buildings are joined by open courtyards, and on a winter night every wrong turn is a walk through the cold. When a lift is out of order, everybody finds out only when they stand in front of it.

In exit interviews with 336 first-time outpatients at Gandhi Medical College, Bhopal, 41 % said they took more than 10 minutes to reach their destination ([2026](https://www.ijcmph.com/index.php/ijcmph/article/view/15904)). At the Civil Hospital in Narnaul, a newspaper found that patients often need 15 to 20 minutes to reach a room one or two minutes away ([November 2026](https://www.amarujala.com/haryana/mahendragarh-narnaul/no-staff-at-the-inquiry-counter-patients-left-wandering-in-the-hospital-narnol-news-c-196-1-nnl1005-148235-2026-11-29)). At Hamidia Hospital in Bhopal, another one found more than 4 of the 13 lifts of one block closed, and 12 of them a week before ([2024](http://web.archive.org/web/20250319060652/https://www.dailypioneer.com/2024/state-editions/more-than-four-lifts-in-hamidia-hospital-non-functional.html)).

## 📊 Does it help?

| | Result |
| --- | --- |
| 120 patient sentences in Hindi, Hinglish and English | the AI finds the right room for 99 %, and never sends anybody to a wrong one. A room name word for word: 7.5 % |
| 880 simulated walks with the bad sensors of a cheap phone | 99 % end at the right door, and all 75 wrong turns were noticed |
| Trips through the winter cold | for 92 % of them there is a warmer way: 0 m instead of 25 m in the open |
| Real people, signs against Wayfinder | [take the 3 minute test](https://azpjn69hoa.execute-api.ap-south-1.amazonaws.com/trial.html), [results so far](https://azpjn69hoa.execute-api.ap-south-1.amazonaws.com/trial.html?results) |

How this was measured, more cases from Indian hospitals, and the limits: [benchmark/README.md](benchmark/README.md). The scripts run with `npm run benchmark`.

![The three results from the demo video: 99 %, 99 % and 92 %](docs/demo-results.jpg)

## ✨ What it does

- **From here to there.** Pick or type a start and a destination: a name, a room number, or a need ("khoon kahan milega", "बुखार"). The demo hospital has 3 blocks, 4 floors and 421 numbered rooms.
- **Shortest way, or the warm way.** When the shortest way crosses an open courtyard, the app also shows a longer one that stays indoors as far as it can, with the metres in the cold for both.
- **A closed lift is reported once.** Anyone can mark a lift, stairs or corridor as closed. Everybody on that way gets another one within seconds, with the extra distance. A report goes away after 4 hours, or when somebody says the lift works again.
- **Follow-ups in your own words.** "lift band hai yaar", "mummy cannot climb stairs" or "now take me to the pharmacy" change the way you are on.
- **Photos.** A photo of the slip sets the destination. A photo of a sign sets where you are.
- **Live guidance, like a car navigation for corridors.** The phone counts your steps and feels your turns. It says "in 10 m turn left", shows the corridor in 3D and a round map that turns with you, and warns you as soon as you face the wrong way. Walk into a wrong corridor, and you get a new way from there. If the position is a little off, tap "I am here" and pick the number on the nearest door. On a laptop, the arrow keys do the walking.
- **Or one big step at a time,** in Hindi or English, read aloud, with a 3D view of the corridor you should see, door numbers and signs included.
- **Works without internet** after the first visit: map, search, routes and simple messages run on the phone.

The route is always calculated on the map. The AI only reads what people say or show, and its answer is checked against the real rooms, lifts and stairs, so it cannot invent a place.

## 📸 Screens

| Ask in your own words | Walk with it |
| --- | --- |
| ![The way to the Blood Bank on the 3D map, 20 m of it in the cold, and the calls to AWS](docs/demo-ask.jpg) | ![Live guidance on a phone: in 5 m take Lift A2 on your left, with the corridor in 3D](docs/demo-walk.jpg) |
| "khoon kahan milega?" becomes the way to the Blood Bank, with the metres in the cold. | The phone counts steps and turns, and Amazon Polly reads each step aloud. |
| **A wrong turn is caught** | **A closed lift, shared** |
| ![The red sign: you are going the wrong way, turn around](docs/demo-wrong-way.jpg) | ![Two phones and the DynamoDB table: one reports the lift, the other gets a new way](docs/demo-closed-lift.jpg) |
| Face the wrong way, and the sign turns red at once. | One phone reports Lift A2. The row lands in DynamoDB, and the second phone gets another way. |

These are frames from the demo video. The orange panel lists the calls the app makes to AWS while it is used, with the status and the time of each. The `GET /` line was added by hand. In the recording the arrow keys stand in for the phone's sensors.

## 🧩 How it is built

```mermaid
flowchart LR
  Phone["Phone: map, search, routes, 3D, steps and turns"] --> Api[Amazon API Gateway]
  Api --> Fn[AWS Lambda]
  Fn -. "built in, not open on our account yet" .-> Bedrock["Amazon Bedrock: messages and photos"]
  Fn -. "built in, needs a paid plan" .-> Transcribe["Amazon Transcribe: speech to text"]
  Fn --> Polly["Amazon Polly: reads steps aloud"]
  Fn --> Dynamo["Amazon DynamoDB: closed lifts and ways, test results"]
  Fn -- "while Bedrock does not answer" --> Claude["Claude API, key in AWS Parameter Store"]
```

| Part | Where |
| --- | --- |
| Rooms and departments of the hospital | `public/rooms.js` |
| Corridors, lifts, stairs and links made from them | `public/building.js` |
| Dijkstra with cold, step-free and closed ways | `public/route.js` |
| Left, right, turn around | `public/directions.js` |
| Live guidance: position, steps and turns of the phone, voice | `public/tracker.js`, `public/sensors.js`, `public/live*.js`, `public/here.js`, `public/voice.js` |
| 3D view (Three.js) | `public/scene*.js` |
| Landing page: the scrolled walk, its timing, fog and lamps | `public/landing.js`, `public/tour.js`, `public/scene-mood.js` |
| Test with real people, signs against the app | `public/trial*`, `public/free-walk.js`, `api/trials.js` |
| API | `api/app.js` |
| AI question and the check of its answer | `api/understand.js` |
| AWS resources (SAM) | `template.yaml` |

To describe another hospital, change `public/rooms.js` and the few positions at the top of `public/building.js`. The map, search, routes, 3D view and the AI's list of rooms all follow from them.

## ⚡ AWS, service by service

![The parts on AWS: API Gateway, Lambda, two DynamoDB tables, Polly, Bedrock and Parameter Store](docs/aws-architecture.jpg)

Everything is in `template.yaml` and runs in ap-south-1 (Mumbai).

| Service | What it does here |
| --- | --- |
| **Amazon API Gateway** (HTTP API) | The one address for the site and the API. It slows down heavy use: 50 requests a second in general, and 1 a second on the routes that call the AI, the voice or write a report. |
| **AWS Lambda** | One function (Node.js 24, arm64, 512 MB) serves the site and answers the API: `api/index.js`, `api/app.js`. |
| **Amazon DynamoDB** | Table `Reports`: closed lifts and ways. Each row has an `expiresAt` time 4 hours ahead, and DynamoDB removes it by itself (TTL). Table `Trials`: results of the test with real people, with no names. Both are paid per request. |
| **Amazon Polly** | Reads each step aloud in Hindi and English with the neural voice Kajal (`POST /api/speak`). |
| **Amazon Bedrock** | Asked first to read messages and photos (Amazon Nova 2 Lite). Our new account still has a limit of zero there, so the Claude API answers in its place. |
| **AWS Systems Manager Parameter Store** | Keeps the key of the Claude API, so it is in neither the code nor the template. The function reads it from there. |
| **Amazon Transcribe** | Built in for speech to text (`POST /api/listen`), and switched off while we are on the Free plan. The browser listens in its place. |
| **AWS SAM and CloudFormation** | One template makes all 7 resources, and `sam deploy` brings up the whole stack. |

From the AWS console of the running stack:

| CloudFormation: the 7 resources | Lambda: the function behind API Gateway | DynamoDB: a closed lift in `Reports` |
| --- | --- | --- |
| ![The CloudFormation stack wayfinder with its 7 resources](docs/aws-cloudformation.jpg) | ![The Lambda function with API Gateway as its trigger](docs/aws-lambda.jpg) | ![The table Reports with the row lift-a2 and its expiry time](docs/aws-dynamodb.jpg) |

| Route | What it does |
| --- | --- |
| `GET /api/reports` | The lifts, stairs and corridors that are closed now. |
| `POST /api/reports` | Marks one as closed, or as working again. |
| `POST /api/ask` | A sentence in Hindi, Hinglish or English. The answer is a room or a change to the way, checked against the real map. |
| `POST /api/photo` | A photo of a slip or of a sign. |
| `POST /api/speak` | Text to speech with Amazon Polly. |
| `POST /api/listen` | Speech to text with Amazon Transcribe (off on our plan). |
| `GET` and `POST /api/trials` | The results of the test with real people. |

## 🏃 Run it

Needs Node.js 24 or newer.

```sh
npm install
cp .env.example .env   # add an Anthropic API key
npm run dev            # http://localhost:4173
npm test
```

The local version needs no AWS account. Claude reads messages and photos in place of Bedrock, and reports are kept in memory. Without a key the app still finds places and routes. Speech in and out is left to the browser. `npm test` runs 124 tests of the routes, the guidance, the search and the API.

## 🚀 Deploy to AWS

```sh
npm run build && sam build && sam deploy --guided --region ap-south-1   # the first time
npm run deploy                                                          # after that
```

New AWS accounts start with limits, so the app has a way around each one:

- **Bedrock** can start with a limit of 0 until AWS Support raises it. Store an Anthropic API key as a SecureString named `wayfinder-claude-key` in AWS Systems Manager Parameter Store, and Claude answers whenever Bedrock does not. Without it, the phone finds places by its own search.
- **Lambda** runs only 10 calls at a time, and CloudFront needs a check by AWS Support first. So `npm run build` packs the app into a few files, and the page tries again when the server is busy.
- **Transcribe** is not part of the Free plan. `UseTranscribe=false` lets the browser read speech, which may send the audio to the maker of the browser. On a paid plan, set it to `true`.

## 🔀 Compared with other open source projects

The closest ones we found on GitHub on 20 December 2026. Each does something better than Wayfinder. All were updated in the last three months.

| Project | Knows where you are by | Better than Wayfinder at | What Wayfinder adds |
| --- | --- | --- | --- |
| [c3nav](https://github.com/c3nav/c3nav) | measured Wi-Fi | used at real events for years, map editor, public API | no survey of access points, Hindi, hospital words, 3D |
| [mediRoute](https://github.com/cipheroot6/mediRoute) | QR code, then the camera (AR) | position, arrows on the real floor, maps from a real floor plan | works on phones without AR, without internet and in Hindi, warns on a wrong turn |
| [masarak-v2](https://github.com/abdulmajeedalmabadi-lgtm/masarak-v2) | QR code, steps as a hint | joins the queue of the clinic, screens for the staff | guidance without a tap at every turn, closed lifts, Hindi |
| [PathGrid](https://github.com/mohammad-mutasim-fuad/PathGrid-Accessible-Indoor-Navigation-System) | QR code, then taps | real floor plans, closures with an end date, inbox for the staff | follows the walk live, 3D, sentences and photos of slips |
| [MyKTAMap](https://github.com/Karmakta91/MyKTAMap) | steps and compass, for underground galleries | learns the step length over many walks | hospital words, Hindi, closed lifts shared between phones |

We read their documents and parts of their code, and did not test them side by side. The warm way indoors is something we did not see in any of them.

## 🚧 Limits

- The hospital is made up. A real one needs its own floor plan.
- GPS does not work indoors, so the app has to be told the start: type it, open a QR link such as `/?at=reception`, or take a photo of a sign. From there it counts steps, learns at the first corner how long they are, and corrects itself at every turn. On a long straight corridor it can be some metres off, until the next turn or one tap on "I am here".
- Phones cannot feel a lift, so you confirm the new floor with one tap. Walking backwards without turning round is not noticed.
- Steps and turns are worked out on the phone and are never sent anywhere.
- A photo of a slip is made smaller on the phone and sent to the AI (Bedrock, today the Claude API) to be read. Wayfinder itself stores no photos and no messages.
- Anyone can report a way as closed. Real use needs a staff login or several reports before a way is closed for everybody.
- It gives no medical advice.

## 🎨 Design

The screens are quiet on purpose, so that the way is the only thing with a strong colour. Everything is made of one soft surface with the light from the top left: what you can press stands out of it and goes in under the finger, and fields and the way you chose are pressed in. The line on the floor has two colours everywhere, on the landing page, the map, the 3D view and the cards: **orange is inside, blue is out in the cold.** While you walk outside, the sign and your dot on the round map turn blue and the rim of the map frosts over; through the door it clears. Nothing moves for ever, and all motion is off for people who asked their phone for less of it. The landing page is no film. It is the app's own 3D hospital and its own live guidance, walked by the scroll bar, with a wrong turn on purpose.

The typeface is [Anek Devanagari and Anek Latin](https://github.com/EkType/Anek) by Ek Type, under the SIL Open Font License (`public/fonts/LICENSE.txt`). 3D runs on [Three.js](https://threejs.org) (MIT).

## 🤖 AI tools used

Claude Code helped to plan, write and test the code.

## 👥 Team

Team LNCTE CSE-DS: [shaunmortal](https://github.com/shaunmortal) and [harsh-1-code](https://github.com/harsh-1-code).
