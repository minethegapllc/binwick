# Binwick

**Simple part libraries and nested assembly trees built for the workbench.**

Binwick gives makers and small shops a calm alternative to sprawling spreadsheets
and enterprise PLM. Keep one library of parts, group them into sub-assemblies you
can reuse, and see the whole build as an indented BOM at a glance.

It's made for solo builders, drafters and small workshops. It runs in your browser
and saves on your own computer. No account, no server, no CAD or ERP needed.

## Why not just a spreadsheet?

In a spreadsheet, the same screw gets copied into every BOM that uses it. Change it
once and you're off hunting for the rest. Binwick keeps each part in one place, so
one change is enough.

## What you can do

**Build your tree**
- Drag parts and sub-assemblies in from the library.
- Drag a line up or down to move it, sideways to change its level. Tab and Shift+Tab
  work too. You can go 5 levels deep.
- Right-click a part and pick **Create sub-assy** to start a sub-assembly from it.
- Add a part that's already in the same assembly and the quantity goes up. The same
  part in two different sub-assemblies stays on two lines.
- Use a sub-assembly in several places and it's still one thing: change what's in it
  once, and every place follows.
- Undo, redo, see the total cost, print, or export to CSV.

**Keep a tidy library**
- Try things out freely. Your edits stay in the BOM, marked `*`, until you pick
  **Save to Library**. You'll see what will change before it does. The rev goes up
  and every place that uses the item is updated.
- Right-click a library item to edit it, or to copy it into a new one.
- Each part number is used once. `pn-100` and ` PN-100 ` count as the same number.

**Save as you go**
- Every change is saved as you make it. The top bar says *Saved in this browser*, or
  *Not saved* with a **Try again** button.
- Your work lives in that one browser on that one computer. Clearing the browser's
  site data erases it.
- So save a backup now and then. **Save backup** puts your BOM and whole library in
  one file. **Open backup** brings them back, or moves them to another computer. It
  replaces what's open, and asks first. Backups aren't automatic.
- Undo starts fresh when you reload the page.

## Get it running

You'll need [Node.js](https://nodejs.org) 22.13 or newer. The first time only:

```bash
npm ci
```

Then, whenever you want to use it:

```bash
npm run dev
```

Open <http://localhost:5173/binwick/>. It starts with a made-up sample BOM, so
there's something to poke at.

### Or run it with Docker

With [Docker Desktop](https://www.docker.com/products/docker-desktop/) you don't need
Node.js or an open terminal:

```bash
docker compose up -d --build
```

Open the same address, <http://localhost:5173/binwick/>. Binwick now starts whenever
Docker Desktop does. Run that command again after changing the code, and
`docker compose down` to turn it off.

Your work stays in your browser, not in the container, so rebuilding or deleting the
container doesn't touch it. Use Docker or `npm run dev`, not both at once: they share
one address, because that's where your browser keeps your work.

### Other commands

| Command | What it does |
| --- | --- |
| `npm run build` | Builds the site into `dist/` |
| `npm run preview` | Serves that build locally |
| `npm test` | Tests the BOM logic and saving, about a second |
| `npm run test:browser` | Tests the app with a real mouse and keyboard, in Edge |

## Not on the bench yet

- More than one BOM at a time. There's room for it in the database, but the app opens
  one.
- Opening a single BOM file without its library, such as
  [`samples/sample-bom.json`](samples/sample-bom.json). The format works, but only
  backups have a button.
- Weight, thickness and finish. They're stored and added up, but not shown.
- Excel export. CSV opens in Excel.

To keep things simple, Binwick won't do live co-editing, RFQs and POs, approval
routing, MRP or CAD plug-ins.

## Publishing to GitHub Pages

Nothing is published until you ask for it. Set **Settings → Pages → Source** to
**GitHub Actions** once. Then, on the **Actions** tab, pick **Deploy to GitHub Pages**
and press **Run workflow**. It tests, builds and publishes the site, which anyone can
open. It's served from `/binwick/`, so name the repository `binwick`. For a custom
domain, change `BASE_PATH` to `/` in `.github/workflows/deploy.yml`.

Curious how it works inside? See [docs/architecture.md](docs/architecture.md).

## License

Apache-2.0 © 2026 Mine the Gap Consulting LLC. See [LICENSE](LICENSE) and
[NOTICE](NOTICE). The fonts and code it includes have their own licenses, in
[public/licenses.txt](public/licenses.txt).
