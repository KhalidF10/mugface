# Mug Face — setup

Friends rate restaurants out of three mugs on a worldwide Google Map.
Stack: Next.js on Vercel, Firebase (Google sign-in + Firestore), Google Maps + Places.

## 1. Firebase
1. console.firebase.google.com → **Create project** → name `mugface` (skip Analytics).
2. **Build → Authentication → Get started → Sign-in method → Google → Enable → Save.**
3. **Build → Firestore Database → Create database** → production mode → any nearby location.
4. **Firestore → Rules** → paste everything in `firestore.rules` → **Publish**.
5. **Gear → Project settings → Your apps → Web (`</>`)** → register "mugface" → copy the `firebaseConfig` values.

## 2. Google Maps key (same project)
1. console.cloud.google.com → pick the `mugface` project.
2. **Billing** → add a card. **Billing → Budgets & alerts** → $5 alert.
3. **APIs & Services → Library** → enable **Maps JavaScript API** and **Places API (New)**.
4. **APIs & Services → Credentials → Create credentials → API key** → copy it.

## 3. Vercel
1. vercel.com → sign in with GitHub → **Add New → Project** → import this repo.
2. **Environment Variables** — add each name from `.env.example`:
   - `NEXT_PUBLIC_FIREBASE_*` ← the firebaseConfig values (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId)
   - `NEXT_PUBLIC_GOOGLE_MAPS_KEY` ← the Maps key
3. **Deploy** → you get `something.vercel.app`.

## 4. Lock it down
1. Firebase → **Authentication → Settings → Authorized domains → Add** your `.vercel.app` domain.
2. Google Cloud → **Credentials** → your Maps key → **Websites** → `https://your-domain.vercel.app/*`.

## 5. Use it
Open the link, sign in with Google, pick a username, search a restaurant (or tap one on the map) and rate it.
On iPhone: Share → **Add to Home Screen**.

To change the mug face, replace `public/face.jpg` (square photo).
