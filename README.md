# Wayfinder

Find your way inside a big hospital, by the shortest way or by the warm one, and around a lift that is out of order.

Built for Winter Hacks (WeMakeDevs × AWS Builder Center).

**Try it:** https://azpjn69hoa.execute-api.ap-south-1.amazonaws.com/?lang=en (scroll to take the walk from the gate to the lab), or [straight to the app](https://azpjn69hoa.execute-api.ap-south-1.amazonaws.com/?app&lang=en). Both also speak Hindi.

On 20 December 2026 this runs on Lambda, API Gateway, DynamoDB, Polly and Parameter Store. Bedrock and Transcribe are built in but not yet open on our new AWS account, so Claude and the browser stand in for them (see [Deploy to AWS](#deploy-to-aws)).

![The first page: the hospital gate on a foggy evening, with the line that leads inside](docs/landing.jpg)

![The map: the short way and the warm way to the pharmacy, around a closed lift](docs/map.jpg)

## The problem

In a large public hospital people walk from desk to desk with a slip in their hand. The signs are many, the buildings are joined by open courtyards, and on a winter night every wrong turn is a walk through the cold. When a lift is out of order, everybody finds out only when they stand in front of it.

In exit interviews with 336 first-time outpatients at Gandhi Medical College, Bhopal, 41 % said they took more than 10 minutes to reach their destination ([2026](https://www.ijcmph.com/index.php/ijcmph/article/view/15904)). At Hamidia Hospital in the same city, a newspaper found more than 4 of the 13 lifts of one block closed, and 12 of them a week before ([2024](http://web.archive.org/web/20250319060652/https://www.dailypioneer.com/2024/state-editions/more-than-four-lifts-in-hamidia-hospital-non-functional.html)).

## Does it help?

| | Result |
| --- | --- |
| 120 patient sentences in Hindi, Hinglish and English | the AI finds the right room for 99 %, and never sends anybody to a wrong one. A room name word for word: 7.5 % |
| 880 simulated walks with the bad sensors of a cheap phone | 99 % end at the right door, and all 75 wrong turns were noticed |
| Trips through the winter cold | for 92 % of them there is a warmer way: 0 m instead of 25 m in the open |
| Real people, signs against Wayfinder | [take the 3 minute test](https://azpjn69hoa.execute-api.ap-south-1.amazonaws.com/trial.html), [results so far](https://azpjn69hoa.execute-api.ap-south-1.amazonaws.com/trial.html?results) |

How this was measured, the sources and the limits: [benchmark/README.md](benchmark/README.md). The scripts run with `npm run benchmark`.

## What it does

- **From here to there.** Pick or type a start and a destination: a name, a room number, or a need ("khoon kahan milega", "बुखार"). The demo hospital has 3 blocks, 4 floors and 421 numbered rooms.
- **Shortest way, or the warm way.** When the shortest way crosses an open courtyard, the app also shows a longer one that stays indoors as far as it can, with the metres in the cold for both.
- **A closed lift is reported once.** Anyone can mark a lift, stairs or corridor as closed. Everybody on that way gets another one within seconds, with the extra distance. A report goes away after 4 hours, or when somebody says the lift works again.
- **Follow-ups in your own words.** "lift band hai yaar", "mummy cannot climb stairs" or "now take me to the pharmacy" change the way you are on.
- **Photos.** A photo of the slip sets the destination. A photo of a sign sets where you are.
- **Live guidance, like a car navigation for corridors.** The phone counts your steps and feels your turns. It says "in 10 m turn left", shows the corridor in 3D and a round map that turns with you, and warns you as soon as you face the wrong way. Walk into a wrong corridor, and you get a new way from there. On a laptop, the arrow keys do the walking.
- **Or one big step at a time,** in Hindi or English, read aloud, with a 3D view of the corridor you should see, door numbers and signs included.
- **Works without internet** after the first visit: map, search, routes and simple messages run on the phone.

The route is always calculated on the map. The AI only reads what people say or show, and its answer is checked against the real rooms, lifts and stairs, so it cannot invent a place.

## How it is built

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
| Live guidance: position, steps and turns of the phone, voice | `public/tracker.js`, `public/sensors.js`, `public/live*.js`, `public/voice.js` |
| 3D view (Three.js) | `public/scene*.js` |
| Landing page: the scrolled walk, its timing, fog and lamps | `public/landing.js`, `public/tour.js`, `public/scene-mood.js` |
| Test with real people, signs against the app | `public/trial*`, `public/free-walk.js`, `api/trials.js` |
| API | `api/app.js` |
| AI question and the check of its answer | `api/understand.js` |
| AWS resources (SAM) | `template.yaml` |

To describe another hospital, change `public/rooms.js` and the few positions at the top of `public/building.js`. The map, search, routes, 3D view and the AI's list of rooms all follow from them.

## Run it

Needs Node.js 24 or newer.

```sh
npm install
cp .env.example .env   # add an Anthropic API key
npm run dev            # http://localhost:4173
npm test
```

The local version needs no AWS account. Claude reads messages and photos in place of Bedrock, and reports are kept in memory. Without a key the app still finds places and routes. Speech in and out is left to the browser.

## Deploy to AWS

```sh
npm run build && sam build && sam deploy --guided --region ap-south-1   # the first time
npm run deploy                                                          # after that
```

New AWS accounts start with limits, so the app has a way around each one:

- **Bedrock** can start with a limit of 0 until AWS Support raises it. Store an Anthropic API key as a SecureString named `wayfinder-claude-key` in AWS Systems Manager Parameter Store, and Claude answers whenever Bedrock does not. Without it, the phone finds places by its own search.
- **Lambda** runs only 10 calls at a time, and CloudFront needs a check by AWS Support first. So `npm run build` packs the app into a few files, and the page tries again when the server is busy.
- **Transcribe** is not part of the Free plan. `UseTranscribe=false` lets the browser read speech, which may send the audio to the maker of the browser. On a paid plan, set it to `true`.

## Limits

- The hospital is made up. A real one needs its own floor plan.
- GPS does not work indoors, so the app has to be told the start: type it, open a QR link such as `/?at=reception`, or take a photo of a sign. From there it counts steps, learns at the first corner how long they are, and corrects itself at every turn. On a long straight corridor it can be some metres off.
- Phones cannot feel a lift, so you confirm the new floor with one tap. Walking backwards without turning round is not noticed.
- Steps and turns are worked out on the phone and are never sent anywhere.
- A photo of a slip is made smaller on the phone and sent to the AI (Bedrock, today the Claude API) to be read. Wayfinder itself stores no photos and no messages.
- Anyone can report a way as closed. Real use needs a staff login or several reports before a way is closed for everybody.
- It gives no medical advice.

## Design

The screens are quiet on purpose, so that the way is the only thing with a strong colour. The line on the floor has two colours everywhere, on the landing page, the map, the 3D view and the cards: **orange is inside, blue is out in the cold.** The landing page is no film. It is the app's own 3D hospital and its own live guidance, walked by the scroll bar, with a wrong turn on purpose.

The typeface is [Anek Devanagari and Anek Latin](https://github.com/EkType/Anek) by Ek Type, under the SIL Open Font License (`public/fonts/LICENSE.txt`). 3D runs on [Three.js](https://threejs.org) (MIT).

## AI tools used

Claude Code helped to plan, write and test the code.
