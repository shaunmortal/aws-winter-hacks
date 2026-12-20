# Wayfinder

Find your way inside a big hospital, by the shortest way or by the warm one, and around a lift that is out of order.

Built for Winter Hacks (WeMakeDevs × AWS Builder Center).

**Try it:** https://azpjn69hoa.execute-api.ap-south-1.amazonaws.com

On 20 December 2026 this runs on Lambda, API Gateway, DynamoDB, Polly and Parameter Store. Bedrock and Transcribe are built in but not yet open on our new AWS account, so Claude and the browser stand in for them (see [Deploy to AWS](#deploy-to-aws)).

## The problem

In a large public hospital people walk from desk to desk with a slip in their hand. The signs are many, the buildings are joined by open courtyards, and on a winter night every wrong turn is a walk through the cold. When a lift is out of order, everybody finds out only when they stand in front of it.

## What it does

- **From here to there.** Pick or type a start and a destination: a name, a room number, or a need ("khoon kahan milega", "बुखार"). The demo hospital has 3 blocks, 4 floors and 421 numbered rooms.
- **Shortest way, or the warm way.** When the shortest way crosses an open courtyard, the app also shows a longer one that stays indoors as far as it can, with the metres in the cold for both.
- **A closed lift is reported once.** Anyone can mark a lift, stairs or corridor as closed. Everybody on that way gets another one within seconds, with the extra distance. A report goes away after 4 hours, or when somebody says the lift works again.
- **Follow-ups in your own words.** "lift band hai yaar", "mummy cannot climb stairs" or "now take me to the pharmacy" change the way you are on.
- **Photos.** A photo of the slip sets the destination. A photo of a sign sets where you are.
- **One big step at a time,** in Hindi or English, read aloud, with a 3D view of the corridor you should see, door numbers and signs included.
- **Works without internet** after the first visit: map, search, routes and simple messages run on the phone.

The route is always calculated on the map. The AI only reads what people say or show, and its answer is checked against the real rooms, lifts and stairs, so it cannot invent a place.

## How it is built

```mermaid
flowchart LR
  Phone["Phone: map, search, routes, 3D"] --> Api[Amazon API Gateway]
  Api --> Fn[AWS Lambda]
  Fn --> Bedrock["Amazon Bedrock: messages and photos"]
  Fn --> Transcribe["Amazon Transcribe: speech to text"]
  Fn --> Polly["Amazon Polly: reads steps aloud"]
  Fn --> Dynamo["Amazon DynamoDB: closed lifts and ways"]
  Fn -. "while Bedrock does not answer" .-> Claude["Claude API, key in AWS Parameter Store"]
```

| Part | Where |
| --- | --- |
| Rooms and departments of the hospital | `public/rooms.js` |
| Corridors, lifts, stairs and links made from them | `public/building.js` |
| Dijkstra with cold, step-free and closed ways | `public/route.js` |
| Left, right, turn around | `public/directions.js` |
| 3D view (Three.js) | `public/scene*.js` |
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
sam build && sam deploy   # settings are in samconfig.toml
```

New AWS accounts can have two services closed, so each has a stand-in:

- **Bedrock** can start with a limit of 0 until AWS Support raises it. Store an Anthropic API key as a SecureString named `wayfinder-claude-key` in AWS Systems Manager Parameter Store, and Claude answers whenever Bedrock does not. Without it, the phone finds places by its own search.
- **Transcribe** is not part of the Free plan. `UseTranscribe=false` lets the browser read speech, which may send the audio to the maker of the browser. On a paid plan, set it to `true`.

## Limits

- The hospital is made up. A real one needs its own floor plan.
- The app does not track people indoors. You say where you are, open a QR link such as `/?at=reception`, or take a photo of a sign.
- Anyone can report a way as closed. Real use needs a staff login or several reports before a way is closed for everybody.
- It gives no medical advice.

## AI tools used

Claude Code helped to plan, write and test the code.
