# Pocket Budget

Android-first personal budgeting app built with Expo, React Native, and SQLite.

## MVP Features

- Track recurring and one-off income and expenses
- Add categories and notes to entries
- Save a current bank balance snapshot
- Forecast leftover budget before the next primary recurring income date
- Show how much is safe to spend on a credit card before payday
- Surface simple warnings and category-based spending suggestions

## Local Development

```bash
npm install
npm start
```

## Verify the App

```bash
npm run typecheck
npx expo export --platform android
```

## Build an APK

The repo already includes an `eas.json` preview profile that outputs an APK.

```bash
npx eas login
npx eas build -p android --profile preview
```

After the EAS build completes, download the generated APK and install it on your Android device.
