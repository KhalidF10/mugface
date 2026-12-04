"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { APIProvider, Map, AdvancedMarker, useMap, useMapsLibrary } from "@vis.gl/react-google-maps";
import { onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import {
  collection, doc, onSnapshot, getDoc, setDoc, deleteDoc, writeBatch, serverTimestamp,
} from "firebase/firestore";
import { auth, db, google, configured } from "../lib/firebase";

const MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY || "";
const MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAP_ID || "DEMO_MAP_ID";
const RIYADH = { lat: 24.7136, lng: 46.6753 };
const LABEL = { 1: "Meh", 2: "Decent", 3: "Must go" };
const FIELDS = ["displayName", "formattedAddress", "location"];

const Mugs = ({ n, className = "" }) => (
  <span className={"mugs " + className} aria-label={`${n} of 3 mugs`}>
    {[1, 2, 3].map((i) => <span key={i} className={"mug" + (i <= Math.round(n) ? "" : " off")} />)}
  </span>
);
const ringColor = (s) => (!s ? "#9b8b7c" : s >= 2.5 ? "var(--ok)" : s >= 1.5 ? "var(--gold)" : "var(--red)");
const round1 = (x) => Math.round(x * 10) / 10;

export default function Home() {
  const [user, setUser] = useState(undefined);
  const [profile, setProfile] = useState(undefined);

  useEffect(() => (auth ? onAuthStateChanged(auth, setUser) : setUser(null)), []);
  useEffect(() => {
    if (!user) { setProfile(user === null ? null : undefined); return; }
    return onSnapshot(doc(db, "users", user.uid), (s) => setProfile(s.exists() ? s.data() : null));
  }, [user]);

  if (!configured) return <Splash text="Almost there: add the Firebase keys in Vercel (see SETUP.md), then redeploy." />;
  if (user === undefined || (user && profile === undefined)) return <Splash text="Loading…" />;
  if (!user) return <Splash text="Rate restaurants with your friends, out of three mugs." action={
    <button className="btn pri" onClick={() => signInWithPopup(auth, google).catch(() => {})}>Sign in with Google</button>} />;
  if (!profile?.username) return <div className="splash"><UsernameForm user={user} /></div>;

  return (
    <APIProvider apiKey={MAPS_KEY} libraries={["places", "marker"]}>
      <MugApp user={user} profile={profile} />
    </APIProvider>
  );
}

function Splash({ text, action }) {
  return (
    <main className="splash">
      <div>
        <img className="logo mug" src="/face.jpg" alt="" />
        <h1>Mug Face</h1>
        <p>{text}</p>
        {action}
      </div>
    </main>
  );
}

function UsernameForm({ user, current, onDone }) {
  const [name, setName] = useState(current || "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault();
    const u = name.trim().replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9_.]{2,20}$/.test(u)) return setErr("2–20 letters, numbers, _ or .");
    if (u === current) return onDone?.();
    setBusy(true); setErr("");
    try {
      const claim = await getDoc(doc(db, "usernames", u));
      if (claim.exists()) { setBusy(false); return setErr("@" + u + " is taken"); }
      const b = writeBatch(db);
      b.set(doc(db, "usernames", u), { uid: user.uid });
      b.set(doc(db, "users", user.uid), { username: u, updatedAt: serverTimestamp() });
      if (current) b.delete(doc(db, "usernames", current));
      await b.commit();
      onDone?.();
    } catch { setErr("Couldn't save. Try another name."); }
    setBusy(false);
  }
  return (
    <form onSubmit={save} style={{ width: "min(420px,100%)", textAlign: "left" }}>
      <h2>Pick your mug name</h2>
      <p className="sub">Friends see this on every rating you make.</p>
      <label htmlFor="un">Username</label>
      <input id="un" className="field" maxLength={20} autoComplete="off" autoCapitalize="none"
        placeholder="e.g. khalid" value={name} onChange={(e) => setName(e.target.value)} />
      <div className="err">{err}</div>
      <div className="row">
        <button className="btn pri" disabled={busy}>Save</button>
        {current && <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>}
      </div>
    </form>
  );
}

function MugApp({ user, profile }) {
  const [places, setPlaces] = useState({});
  const [ratings, setRatings] = useState([]);
  const [users, setUsers] = useState({});
  const [wants, setWants] = useState({});
  const [sel, setSel] = useState("all");
  const [open, setOpen] = useState(null); // {id, name, address, lat, lng, isNew}
  const [sheet, setSheet] = useState(null); // "list" | "me"

  useEffect(() => {
    const u1 = onSnapshot(collection(db, "places"), (s) =>
      setPlaces(Object.fromEntries(s.docs.map((d) => [d.id, { id: d.id, ...d.data() }]))));
    const u2 = onSnapshot(collection(db, "ratings"), (s) => setRatings(s.docs.map((d) => d.data())));
    const u3 = onSnapshot(collection(db, "users"), (s) =>
      setUsers(Object.fromEntries(s.docs.map((d) => [d.id, d.data()]))));
    const u4 = onSnapshot(collection(db, "users", user.uid, "wants"), (s) =>
      setWants(Object.fromEntries(s.docs.map((d) => [d.id, true]))));
    return () => { u1(); u2(); u3(); u4(); };
  }, [user.uid]);

  const byPlace = useMemo(() => {
    const m = {};
    for (const r of ratings) (m[r.placeId] ||= []).push(r);
    for (const k in m) m[k].sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0));
    return m;
  }, [ratings]);
  const avg = (pid) => { const r = byPlace[pid] || []; return r.length ? r.reduce((s, x) => s + x.mugs, 0) / r.length : 0; };
  const score = (pid) => (sel === "all" || sel === "want" ? avg(pid) : (byPlace[pid] || []).find((r) => r.uid === sel)?.mugs || 0);
  const visible = Object.values(places).filter((p) =>
    sel === "all" ? true : sel === "want" ? wants[p.id] : (byPlace[p.id] || []).some((r) => r.uid === sel));
  const raters = Object.entries(users).filter(([id, u]) => u.username && ratings.some((r) => r.uid === id));
  const uname = (id) => (users[id]?.username ? "@" + users[id].username : "@someone");

  return (
    <div className="app">
      <header className="top">
        <img className="logo mug" src="/face.jpg" alt="" />
        <h1>Mug Face</h1>
        <button className="me" onClick={() => setSheet("me")}>@{profile.username}</button>
      </header>
      <div>
        <PlaceSearch onPick={setOpen} />
        <nav className="chips" aria-label="Whose ratings">
          {[["all", "Everyone"], ["want", "Want to go"], ...raters.map(([id]) => [id, uname(id)])].map(([k, l]) => (
            <button key={k} className="chip" aria-pressed={sel === k} onClick={() => setSel(k)}>{l}</button>
          ))}
        </nav>
      </div>
      <section className="stage">
        <div className="map">
          <Map defaultCenter={RIYADH} defaultZoom={11} mapId={MAP_ID} gestureHandling="greedy"
            disableDefaultUI clickableIcons onClick={(e) => {
              if (e.detail.placeId) { e.stop(); setOpen({ id: e.detail.placeId, fetch: true }); }
            }}>
            {visible.map((p) => {
              const s = score(p.id);
              return (
                <AdvancedMarker key={p.id} position={{ lat: p.lat, lng: p.lng }} onClick={() => setOpen(p)} title={p.name}>
                  <div className="pin" style={{ borderColor: ringColor(s) }}>{s ? <b>{round1(s)}</b> : null}</div>
                </AdvancedMarker>
              );
            })}
          </Map>
        </div>
        <button className="float listBtn" onClick={() => setSheet("list")}>Ranked list ({visible.length})</button>
        <LocateButton />
      </section>

      {sheet === "list" && (
        <Sheet onClose={() => setSheet(null)}>
          <h2>{sel === "all" ? "The crew's ranking" : sel === "want" ? "Want to go" : uname(sel) + "'s ranking"}</h2>
          <p className="sub">Tap a place to see who rated it.</p>
          <div className="list">
            {visible.length ? visible.map((p) => ({ p, s: score(p.id), n: (byPlace[p.id] || []).length }))
              .sort((a, b) => b.s - a.s || b.n - a.n).map(({ p, s, n }, i) => (
                <button key={p.id} className="tk" onClick={() => { setSheet(null); setOpen(p); }}>
                  <span className="rk">{s ? i + 1 : "–"}</span>
                  <h3>{p.name}</h3>
                  <span className="meta">{n ? `${n} rating${n > 1 ? "s" : ""}` : "not rated yet"} · {p.address}</span>
                  <Mugs n={s} />
                </button>
              )) : <div className="empty">Nothing here yet. Search for a restaurant, or tap one on the map.</div>}
          </div>
        </Sheet>
      )}

      {sheet === "me" && (
        <Sheet onClose={() => setSheet(null)}>
          <UsernameForm user={user} current={profile.username} onDone={() => setSheet(null)} />
          <div className="row"><button className="btn ghost" onClick={() => signOut(auth)}>Sign out</button></div>
        </Sheet>
      )}

      {open && (
        <PlaceSheet key={open.id} start={open} known={places[open.id]} reviews={byPlace[open.id] || []}
          user={user} uname={uname} wanted={!!wants[open.id]} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}

function Sheet({ children, onClose }) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="veil" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true">{children}</div>
    </div>
  );
}

function PlaceSearch({ onPick }) {
  const map = useMap();
  const lib = useMapsLibrary("places");
  const [q, setQ] = useState("");
  const [sugs, setSugs] = useState([]);
  const token = useRef(null);

  useEffect(() => {
    if (!lib || q.trim().length < 2) { setSugs([]); return; }
    token.current ||= new lib.AutocompleteSessionToken();
    const t = setTimeout(async () => {
      try {
        const { suggestions } = await lib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: q, sessionToken: token.current,
          includedPrimaryTypes: ["restaurant", "cafe", "bakery", "meal_takeaway", "coffee_shop"],
          ...(map ? { locationBias: map.getCenter() } : {}),
        });
        setSugs(suggestions.filter((s) => s.placePrediction).slice(0, 6));
      } catch { setSugs([]); }
    }, 250);
    return () => clearTimeout(t);
  }, [q, lib, map]);

  async function pick(s) {
    const place = s.placePrediction.toPlace();
    await place.fetchFields({ fields: FIELDS });
    token.current = null; setQ(""); setSugs([]);
    const p = { id: place.id, name: place.displayName, address: place.formattedAddress,
      lat: place.location.lat(), lng: place.location.lng() };
    map?.panTo({ lat: p.lat, lng: p.lng }); map?.setZoom(16);
    onPick(p);
  }

  return (
    <div className="search">
      <input type="search" placeholder="Search any restaurant, anywhere" value={q}
        onChange={(e) => setQ(e.target.value)} aria-label="Search restaurants" />
      {sugs.length > 0 && (
        <div className="sugs">
          {sugs.map((s) => (
            <button key={s.placePrediction.placeId} onClick={() => pick(s)}>
              {s.placePrediction.mainText?.toString() || s.placePrediction.text.toString()}
              <small>{s.placePrediction.secondaryText?.toString()}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function LocateButton() {
  const map = useMap();
  return (
    <button className="float locBtn" aria-label="Show my location" onClick={() =>
      navigator.geolocation?.getCurrentPosition((p) => {
        map?.panTo({ lat: p.coords.latitude, lng: p.coords.longitude }); map?.setZoom(14);
      })}>📍 Near me</button>
  );
}

function PlaceSheet({ start, known, reviews, user, uname, wanted, onClose }) {
  const lib = useMapsLibrary("places");
  const [p, setP] = useState(known || (start.fetch ? null : start));
  const mine = reviews.find((r) => r.uid === user.uid);
  const [mugs, setMugs] = useState(mine?.mugs || 0);
  const [dish, setDish] = useState(mine?.dish || "");
  const [note, setNote] = useState(mine?.note || "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (p || !lib) return;
    const place = new lib.Place({ id: start.id });
    place.fetchFields({ fields: FIELDS }).then(() => setP({
      id: place.id, name: place.displayName, address: place.formattedAddress,
      lat: place.location.lat(), lng: place.location.lng(),
    })).catch(() => setErr("Couldn't load this place."));
  }, [p, lib, start.id]);

  async function ensurePlace() {
    if (known) return;
    const ref = doc(db, "places", p.id);
    if (!(await getDoc(ref)).exists())
      await setDoc(ref, { name: p.name, address: p.address || "", lat: p.lat, lng: p.lng,
        addedBy: user.uid, createdAt: serverTimestamp() });
  }
  async function save(e) {
    e.preventDefault();
    if (!mugs) return setErr("Pick 1, 2 or 3 mugs");
    setBusy(true); setErr("");
    try {
      await ensurePlace();
      await setDoc(doc(db, "ratings", `${p.id}_${user.uid}`), {
        placeId: p.id, uid: user.uid, mugs, dish: dish.trim().slice(0, 60), note: note.trim().slice(0, 140),
        updatedAt: serverTimestamp(),
      });
      if (wanted) await deleteDoc(doc(db, "users", user.uid, "wants", p.id));
      onClose();
    } catch { setErr("Couldn't save. Check your connection and try again."); }
    setBusy(false);
  }
  async function toggleWant() {
    try {
      await ensurePlace();
      const ref = doc(db, "users", user.uid, "wants", p.id);
      wanted ? await deleteDoc(ref) : await setDoc(ref, { at: serverTimestamp() });
    } catch { setErr("Couldn't update your list."); }
  }
  async function remove() {
    try { await deleteDoc(doc(db, "ratings", `${p.id}_${user.uid}`)); onClose(); }
    catch { setErr("Couldn't remove it."); }
  }

  const a = reviews.length ? reviews.reduce((s, r) => s + r.mugs, 0) / reviews.length : 0;
  return (
    <Sheet onClose={onClose}>
      {!p ? <p className="sub">{err || "Loading…"}</p> : (
        <>
          <h2>{p.name}</h2>
          <p className="sub">{p.address} · <a target="_blank" rel="noopener noreferrer"
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.name)}&query_place_id=${encodeURIComponent(p.id)}`}>
            Open in Google Maps</a></p>
          {reviews.length ? (
            <><Mugs n={a} className="big" /><p className="sub">{round1(a)} mugs from {reviews.length} {reviews.length > 1 ? "friends" : "friend"}</p></>
          ) : <p className="sub">Nobody has rated this yet. Be first.</p>}

          <form onSubmit={save}>
            <label>Your mugs</label>
            <div className="pick">
              {[1, 2, 3].map((m) => (
                <button type="button" key={m} aria-pressed={mugs === m} onClick={() => setMugs(m)}>
                  <Mugs n={m} />{LABEL[m]}
                </button>
              ))}
            </div>
            <label htmlFor="dish">Best dish</label>
            <input id="dish" className="field" maxLength={60} value={dish} onChange={(e) => setDish(e.target.value)} placeholder="What to order" />
            <label htmlFor="note">Verdict</label>
            <input id="note" className="field" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder="One line" />
            <div className="err">{err}</div>
            <div className="row">
              <button className="btn pri" disabled={busy}>{mine ? "Update" : "Save rating"}</button>
              {!mine && <button type="button" className="btn" onClick={toggleWant}>{wanted ? "★ On my list" : "☆ Want to go"}</button>}
              {mine && <button type="button" className="btn ghost" onClick={remove}>Remove my rating</button>}
            </div>
          </form>

          {reviews.map((r) => (
            <div className="rev" key={r.uid}>
              <b>{uname(r.uid)}</b><Mugs n={r.mugs} />
              {r.dish && <p>Order: {r.dish}</p>}
              {r.note && <p>“{r.note}”</p>}
            </div>
          ))}
          <div className="row"><button className="btn ghost" onClick={onClose}>Close</button></div>
        </>
      )}
    </Sheet>
  );
}
