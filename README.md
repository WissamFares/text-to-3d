# Text to 3D

Describe something in plain English and get a blocky 3D model that you can rotate, edit and download.

![The app with a black SUV and the panel that edits a piece](docs/images/app.png)

<!-- When the video is ready, replace the next line with: **[Watch the demo video](LINK)** -->
*Demo video: coming soon.*

## Features

- **Create:** write a sentence, like "a friendly robot waving", and the AI builds the model.
- **Change it with words:** for example "make the roof blue".
- **Change it by clicking:** pick a piece, then change its color or size, or delete it.
- **Go back:** undo, reset to the original model, or restore deleted pieces.
- **Download:** GLB with colors, or STL for 3D printing.

## How it works

```mermaid
flowchart TD
    A["Your sentence"] --> B["React page"]
    B --> C["FastAPI backend"]
    C --> D["Gemini"]
    D -->|"JSON list of pieces"| E{"Python checks<br/>the list"}
    E -->|"wrong: ask once more"| D
    E -->|"correct"| F["Three.js draws<br/>the model"]
```

A model is a list of boxes and cylinders. This is one piece, a hubcap on a wheel:

```json
{
  "name": "hubcap front left",
  "shape": "cylinder",
  "size": [0.28, 0.04],
  "position": [1.35, 0.5, -1.13],
  "rotation": [90, 0, 0],
  "color": "#c0c0c0",
  "attached_to": "wheel front left"
}
```

Sizes and positions are in meters, and rotations are in degrees. The size of a cylinder is its radius and height.

## Decisions I can explain

**The AI returns data, never code.** Gemini only sends a list of pieces. My own code draws them, so the app never runs anything the AI wrote.

**Every answer is checked.** Python checks the shapes, sizes, positions and colors. If something is wrong, the app tells Gemini what the problem is and asks once more. If the second answer is wrong too, the user sees a clear message.

**Python does the angle math.** At first, the AI had to calculate the angles of tilted parts, and arms often had gaps. Now it can send a "rod", which is only a start point and an end point. Python calculates the center, length and angles. Two rods that share a point meet at the joint.

| Before rods | With rods |
|---|---|
| ![A robot with gaps in its raised arm](docs/images/robot-before.png) | ![A robot with a connected raised arm](docs/images/robot.png) |

*These are two separate AI answers, so other details are different too.*

**Attached pieces follow.** Each piece can name the piece it sits on. If you make a wheel bigger, its hubcap grows and moves with it. If you delete the cabin, its windows go too.

**Tests use a fake AI.** They are fast, give the same result every time, and never use the free Gemini limit.

## Gallery

| House | Robot | Cat |
|---|---|---|
| ![A house with a red roof](docs/images/house.png) | ![A blue robot waving](docs/images/robot.png) | ![A white cat](docs/images/cat.png) |

## Tech stack

- **Frontend:** React, TypeScript, Vite, Three.js
- **Backend:** Python, FastAPI, Pydantic
- **AI:** Google Gemini API, free tier
- **Tests:** pytest and the Node.js test runner

## Run it on Windows

These steps use Git Bash. You need:

- [Git](https://git-scm.com/downloads), which includes Git Bash
- [Python](https://www.python.org/downloads/) 3.12
- [Node.js](https://nodejs.org/en/download) 22.18 or newer

### 1. Get the project

```bash
git clone https://github.com/WissamFares/text-to-3d.git
```

```bash
cd text-to-3d/backend
```

### 2. Get a free Gemini key

Sign in to [Google AI Studio](https://aistudio.google.com/apikey) and create an API key. Without a key, you can still open the app and edit the black SUV.

### 3. Create backend/.env

Copy the example file:

```bash
cp .env.example .env
```

Open `backend/.env` in a text editor and fill in your key and a model name. I use `gemini-3.6-flash`. Model names and free limits can change, so check [Google's list of models](https://ai.google.dev/gemini-api/docs/models) and its [limits](https://ai.google.dev/gemini-api/docs/rate-limits) if something stops working.

```
GEMINI_API_KEY=your-key-here
GEMINI_MODEL=gemini-3.6-flash
```

Git ignores this file, so your key stays on your computer.

### 4. Start the backend

Create a virtual environment:

```bash
python -m venv .venv
```

Turn it on:

```bash
source .venv/Scripts/activate
```

Install the packages:

```bash
pip install -r requirements.txt
```

Start the server:

```bash
uvicorn main:app --reload
```

Leave this window open.

### 5. Start the frontend

Open a second Git Bash window in the folder where you cloned the project.

```bash
cd text-to-3d/frontend
```

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173 in your browser.

## Run the tests

They need no Gemini key.

Backend, from the `backend` folder with the virtual environment on:

```bash
pytest
```

Frontend, from the `frontend` folder:

```bash
npm test
```

## Known limits

- It only makes blocky models, from boxes and cylinders.
- Gemini can be slow, or reach its free limit. The app then shows a message.
- Thin details, like windows, may not 3D print.

## Future ideas

- Faster edits: the AI sends only the changes, not the whole model.
- Grouping pieces.
- Suspension: the car leans when one wheel is smaller.

---

I built this project with help from [Claude Code](https://claude.com/claude-code).
