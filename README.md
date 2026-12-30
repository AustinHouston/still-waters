# Still Waters

Memorize Scripture, one fish at a time.

**[See the page](https://austinhouston.github.io/still-waters/)** · **[Try the demo](https://austinhouston.github.io/still-waters/scripture/)**

<p>
<img src="site/shots/dusk.webp" width="200" alt="The lake at dusk, with this week's verses">
<img src="site/shots/letters.webp" width="200" alt="Practicing Psalm 119:105 from first letters">
<img src="site/shots/cabin.webp" width="200" alt="Fish on the cabin wall">
<img src="site/shots/places.webp" width="200" alt="Choosing where to fish">
</p>

Every verse is a fish, one of 153 real freshwater species. Pick a few for the week, practice them a little each day, and the ones you know end up on the cabin wall.

- **Four steps:** Read, Fade, Letters, Memory. A verse moves up the day after you get it without a hint.
- **The lake keeps your hours:** dawn, day, late sun, dusk and night, by the real clock.
- **77 achievements** win clothes for the fisherman, things for the cabin and six more places to fish, from a hidden waterfall to the Sea of Galilee.
- **Lures** mark your themes, and each one can be practiced on its own.
- **History** by week, month and year, with your streak.
- **Three games:** Reel it in, Which water? and The one that got away.
- **Friends:** see each other's streaks and catches, send a nibble or a verse, and visit a cabin. A plaque left alone gathers a cobweb until you dust it off.
- Made for a phone. Add it to the home screen and it opens offline too.

## Run it

Python 3 is all it needs.

```sh
git clone https://github.com/AustinHouston/still-waters
cd still-waters
cp server/.env.example server/.env
python3 server/app.py
```

Then open http://localhost:8770/scripture/. Your progress is kept in `server/data.db`.

### Bible text

No copyrighted Bible text is in this repository. Without keys the app uses 13 sample verses from the KJV, WEB and ASV, which are in the public domain, and marks them "sample".

For the real thing, put your own keys in `server/.env`: the ESV comes from [Crossway's API](https://api.esv.org), the NLT, NASB and KJV from [API.Bible](https://scripture.api.bible), and the NIV, NIrV, NASB 1995, AMP, BSB, WEB and ASV from [YouVersion Platform](https://developers.youversion.com) once you have accepted each Bible's licence there. The app only offers the versions you have a key for. Each service has its own terms and limits, and the app has a page that shows how much of them you have used. Once your API.Bible key is in, `http://localhost:8770/api/bibles?find=NLT` lists the ids to fill in.

### On a Raspberry Pi

Copy the folder over and run `sh pi/setup.sh` on the Pi. It starts the server at every boot and uses [Tailscale](https://tailscale.com) to let your own devices reach it over https, and nobody else.

To share it with friends, make your own account first, then run `sh pi/public.sh`. It opens the app to the internet through Tailscale Funnel. Only people with the link at the top of the Friends tab can join.

## What is where

| Folder | |
| --- | --- |
| `scripture/` | the app: plain HTML, CSS and JavaScript, no build step |
| `server/` | the server, standard library only |
| `tools/` | the scripts that paint the lake, the cabin and the fish (they need Pillow), and the test of the achievement rules: `node tools/awards.test.js scripture` |
| `site/`, `index.html` | the web page |

## License

MIT, see `LICENSE`. The typefaces, Rubik and Gentium Book Plus, are under the SIL Open Font License (`scripture/fonts/OFL.txt`).
