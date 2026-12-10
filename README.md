# Calorie Tracker

A phone-first calorie and nutrient tracker that runs in the browser and can be added to your home screen.

- **Log food** by searching the USDA database (whole foods, detailed vitamins and minerals), searching Open Food Facts (packaged foods and brands), scanning a barcode with the phone camera, or typing it in.
- **Track** calories, protein, carbs, fat, fiber, sugar, sodium and 20+ vitamins and minerals.
- **Targets** set by hand, or calculated from height, weight, age, sex, activity level and goal (Mifflin-St Jeor).
- **Saved foods and meals** you can log in one tap.
- **Weekly history** charts and averages.

All data stays in the browser on your device (localStorage). Use "Download backup" on the Targets tab to keep a copy.

## Running it on a computer

It is plain HTML, CSS and JavaScript with no build step. From this folder run:

```
python3 -m http.server 8000
```

then open http://localhost:8000. (Camera scanning needs HTTPS or localhost.)

## Food data

- USDA FoodData Central (public domain). Without a personal API key the shared `DEMO_KEY` allows about 30 searches an hour; a free key from https://fdc.nal.usda.gov/api-key-signup removes that limit. Paste it on the Targets tab.
- Open Food Facts (ODbL).
- Barcode reading: [html5-qrcode](https://github.com/mebjas/html5-qrcode) 2.3.8 (Apache 2.0), in `vendor/`.
