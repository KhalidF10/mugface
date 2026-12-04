# Mug Face — setup

Friends rate restaurants out of three mugs on a worldwide map.
Stack: Next.js on Vercel, Firebase (Google sign-in + Firestore), free OpenFreeMap vector map (MapLibre, OpenStreetMap data). No Google Cloud billing needed.

Add a restaurant by pasting its Google Maps share link (the server reads the name and location from the link), or search OpenStreetMap.

## 1. Firebase
1. console.firebase.google.com → **Create project** → name `mugface` (skip Analytics).
2. **Build → Authentication → Get started → Sign-in method → Google → Enable → Save.**
3. **Build → Firestore Database → Create database** → production mode → any nearby location.
4. **Firestore → Rules** → paste everything in `firestore.rules` → **Publish**.
5. **Gear → Project settings → Your apps → Web (`</>`)** → register "mugface" → copy the `firebaseConfig` values.

## 2. Vercel
1. vercel.com → sign in with GitHub → **Add New → Project** → import this repo.
2. **Environment Variables** — add each name from `.env.example`:
   - `NEXT_PUBLIC_FIREBASE_*` ← the firebaseConfig values (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId)
3. **Deploy** → you get `something.vercel.app`.

## 3. Lock it down
1. Firebase → **Authentication → Settings → Authorized domains → Add** your `.vercel.app` domain.

## 4. Use it
Open the link, sign in with Google, pick a username, tap **+ Add a place**, paste a Google Maps link, and rate it.
On iPhone: Share → **Add to Home Screen**.

To change the mug face, replace `public/face.jpg` (square photo).
