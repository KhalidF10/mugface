"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import {
  collection, doc, onSnapshot, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp,
} from "firebase/firestore";
import { auth, db, google, configured } from "../lib/firebase";
import { slug } from "../lib/gmaps";

const MapView = dynamic(() => import("./MapView"), { ssr: false });


const Mugs = ({ n, className = "" }) => (
  <span className={"mugs " + className} aria-label={`${n} of 3 mugs`}>
    {[1, 2, 3].map((i) => <span key={i} className={"mug" + (i <= Math.round(n) ? "" : " off")} />)}
  </span>
);
const ringColor = (s) => (!s ? "var(--grey)" : s >= 2.5 ? "var(--ok)" : s >= 1.5 ? "var(--gold)" : "var(--red)");
const round1 = (x) => Math.round(x * 10) / 10;
const FACE_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const faceOf = (u) => (u && typeof u.face === "string" && FACE_RE.test(u.face) ? u.face : null);
const ago = (t) => {
  const s = Math.max(1, (Date.now() - (t?.seconds ? t.seconds * 1000 : Date.now())) / 1000);
  return s < 60 ? "just now" : s < 3600 ? Math.floor(s / 60) + "m ago" : s < 86400 ? Math.floor(s / 3600) + "h ago" : Math.floor(s / 86400) + "d ago";
};
function Avatar({ u, size = 32 }) {
  const f = faceOf(u);
  return f
    ? <span className="ava" style={{ width: size, height: size, backgroundImage: `url("${f}")` }} />
    : <span className="ava ini" style={{ width: size, height: size, fontSize: size * 0.42 }}>{(u?.username || "?")[0].toUpperCase()}</span>;
}

// Square-crop an image file to a small JPEG data URL (stored in Firestore, ~10 KB).
async function fileToFace(file) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  const s = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement("canvas");
  c.width = c.height = 192;
  c.getContext("2d").drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2.4, s, s, 0, 0, 192, 192);
  URL.revokeObjectURL(img.src);
  return c.toDataURL("image/jpeg", 0.8);
}

export default function Home() {
  const [user, setUser] = useState(undefined);
  const [profile, setProfile] = useState(undefined);

  useEffect(() => (auth ? onAuthStateChanged(auth, setUser) : setUser(null)), []);
  useEffect(() => {
    if (!user) { setProfile(user === null ? null : undefined); return; }
    // Don't show "pick a username" from an empty local cache: wait for the server.
    return onSnapshot(doc(db, "users", user.uid), { includeMetadataChanges: true }, (s) => {
      if (s.exists()) setProfile(s.data());
      else if (!s.metadata.fromCache) setProfile(null);
    });
  }, [user]);

  if (!configured) return <Splash text="Almost there: add the Firebase keys in Vercel (see SETUP.md), then redeploy." />;
  if (user === undefined || (user && profile === undefined)) return <Splash text="Loading…" />;
  if (!user) return <Splash text="Rate restaurants with your friends, out of three mugs." action={
    <button className="btn pri" onClick={() => signInWithPopup(auth, google).catch(() => {})}>Sign in with Google</button>} />;
  if (!profile?.username) return <div className="splash"><UsernameForm user={user} /></div>;

  return <MugApp user={user} profile={profile} />;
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
      b.set(doc(db, "users", user.uid), { username: u, updatedAt: serverTimestamp() }, { merge: true });
      if (current) b.delete(doc(db, "usernames", current));
      await b.commit();
      onDone?.();
    } catch { setErr("Couldn't save. Try another name."); }
    setBusy(false);
  }
  return (
    <form onSubmit={save} style={{ width: "min(420px,100%)", textAlign: "left" }}>
      <h2>{current ? "Your username" : "Pick your mug name"}</h2>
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
  const raters = Object.entries(users).filter(([id, u]) => id !== user.uid && u.username && ratings.some((r) => r.uid === id))
    .sort((a, b) => a[1].username.localeCompare(b[1].username));
  const iRated = ratings.some((r) => r.uid === user.uid);
  const feed = useMemo(() => [...ratings].filter((r) => r.updatedAt?.seconds && places[r.placeId])
    .sort((a, b) => b.updatedAt.seconds - a.updatedAt.seconds).slice(0, 40), [ratings, places]);
  const [seen, setSeen] = useState(() => { try { return +localStorage.getItem("mf-seen") || 0; } catch { return 0; } });
  const unread = feed.filter((r) => r.uid !== user.uid && r.updatedAt.seconds * 1000 > seen).length;
  function openFeed() {
    setSheet("feed"); const now = Date.now(); setSeen(now);
    try { localStorage.setItem("mf-seen", String(now)); } catch {}
  }
  const uname = (id) => (users[id]?.username ? "@" + users[id].username : "@someone");
  const [fly, setFly] = useState(null);
  const [shared, setShared] = useState("");
  useEffect(() => { // Android: Google Maps → Share → Mug Face
    const sp = new URLSearchParams(location.search);
    const t = [sp.get("url"), sp.get("text"), sp.get("title")].filter(Boolean).join(" ");
    if (/https?:\/\//.test(t)) { setShared(t); setSheet("add"); history.replaceState(null, "", "/"); }
  }, []);
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)"); setDark(mq.matches);
    const f = (e) => setDark(e.matches); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f);
  }, []);
  const pins = useMemo(() => visible.map((p) => {
    const s = score(p.id);
    const rs = byPlace[p.id] || [];
    const who = sel !== "all" && sel !== "want" ? sel : rs[0]?.uid; // latest rater, or the filtered friend
    const u = users[who];
    return { id: p.id, name: p.name, lat: p.lat, lng: p.lng, color: ringColor(s), badge: s ? String(round1(s)) : "",
      face: who ? faceOf(u) : null, initial: who ? (u?.username || "?")[0].toUpperCase() : "", n: rs.length };
  }), [places, ratings, sel, wants, users]);

  return (
    <div className="app">
      <header className="top">
        <img className="logo mug" src="/face.jpg" alt="" />
        <h1>Mug Face</h1>
        <button className="me" aria-label="Your profile" onClick={() => setSheet("me")}><Avatar u={profile} size={36} /></button>
      </header>
      <nav className="chips" aria-label="Whose ratings">
        {[["all", "Everyone"], ...(iRated ? [[user.uid, "Mine"]] : []), ["want", "Want to go"], ...raters.map(([id]) => [id, uname(id)])].map(([k, l]) => (
          <button key={k} className="chip" aria-pressed={sel === k} onClick={() => setSel(k)}>{l}</button>
        ))}
      </nav>
      <section className="stage">
        <MapView pins={pins} dark={dark} flyTo={fly} onPinClick={(id) => places[id] && setOpen(places[id])} />
        <button className="float addBtn" onClick={() => setSheet("add")}>+ Add a place</button>
        <button className="float listBtn" onClick={() => setSheet("list")}>Ranked <span className="cnt">{visible.length}</span></button>
        <button className="float feedBtn" onClick={openFeed}>Latest{unread > 0 && <span className="dot">{unread}</span>}</button>
        <button className="float locBtn" aria-label="Show my location" onClick={() =>
          navigator.geolocation?.getCurrentPosition((g) => setFly({ lat: g.coords.latitude, lng: g.coords.longitude, zoom: 14 }))}>Near me</button>
      </section>

      {sheet === "list" && (
        <Sheet onClose={() => setSheet(null)}>
          <h2>{sel === "all" ? "The crew's ranking" : sel === "want" ? "Want to go" : sel === user.uid ? "Your ranking" : uname(sel) + "'s ranking"}</h2>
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

      {sheet === "add" && (
        <Sheet onClose={() => setSheet(null)}>
          <AddPlace initialLink={shared} onFound={(p) => { setSheet(null); setFly({ lat: p.lat, lng: p.lng, zoom: 16 }); setOpen(places[p.id] || p); }} />
        </Sheet>
      )}

      {sheet === "feed" && (
        <Sheet onClose={() => setSheet(null)}>
          <h2>Latest</h2>
          <p className="sub">What the crew has been rating.</p>
          <div className="feed">
            {feed.length ? feed.map((r) => (
              <button key={r.placeId + r.uid} className="fi" onClick={() => { setSheet(null); setOpen(places[r.placeId]); setFly({ lat: places[r.placeId].lat, lng: places[r.placeId].lng, zoom: 15.5 }); }}>
                <Avatar u={users[r.uid]} size={40} />
                <span className="ft"><b>{r.uid === user.uid ? "You" : uname(r.uid)}</b> rated <b>{places[r.placeId].name}</b>
                  <small>{ago(r.updatedAt)}{r.dish ? " · order: " + r.dish : ""}</small>
                  {r.note && <em>“{r.note}”</em>}</span>
                <Mugs n={r.mugs} />
              </button>
            )) : <div className="empty">No ratings yet. Add a place to start the feed.</div>}
          </div>
        </Sheet>
      )}

      {sheet === "me" && (
        <Sheet onClose={() => setSheet(null)}>
          <FaceForm user={user} profile={profile} />
          <UsernameForm user={user} current={profile.username} onDone={() => setSheet(null)} />
          <div className="row"><button className="btn ghost" onClick={() => signOut(auth)}>Sign out</button></div>
        </Sheet>
      )}

      {open && (
        <PlaceSheet key={open.id} start={open} known={places[open.id]} reviews={byPlace[open.id] || []}
          user={user} uname={uname} users={users} wanted={!!wants[open.id]} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}

function FaceForm({ user, profile }) {
  const [msg, setMsg] = useState("");
  async function pick(e) {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    setMsg("Saving…");
    try {
      const face = await fileToFace(f);
      await updateDoc(doc(db, "users", user.uid), { face, updatedAt: serverTimestamp() });
      setMsg("Saved ✓");
    } catch { setMsg("Couldn't use that photo. Try another one."); }
  }
  return (
    <div className="faceform">
      <Avatar u={profile} size={84} />
      <div>
        <h2>Your mug</h2>
        <p className="sub">Your face marks the places you rate. Use a close-up selfie.</p>
        <label className="btn pri upl">{faceOf(profile) ? "Change photo" : "Add your face"}
          <input type="file" accept="image/*" onChange={pick} hidden /></label>
        <div className={msg.startsWith("Saved") ? "ok" : "err"}>{msg}</div>
      </div>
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

const dist = (a, b, c, d) => { const R = 6371e3, r = Math.PI / 180, x = (d - b) * r * Math.cos(((a + c) / 2) * r), y = (c - a) * r; return Math.sqrt(x * x + y * y) * R; };

function AddPlace({ onFound, initialLink = "" }) {
  const [link, setLink] = useState(initialLink);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState([]);
  const [near, setNear] = useState(null); // null | "loading" | [] | list
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [needName, setNeedName] = useState(null);
  const tried = useRef("");

  // A pasted Google Maps link is read automatically.
  useEffect(() => {
    const url = (link.match(/https?:\/\/\S+/) || [])[0];
    if (!url || tried.current === url) return;
    tried.current = url;
    (async () => {
      setBusy(true); setMsg("");
      try {
        const r = await fetch("/api/resolve?url=" + encodeURIComponent(url));
        const p = await r.json();
        if (p.lat == null) setMsg("Couldn't read a location from that link. Open the restaurant's page in Google Maps, then Share → Copy link.");
        else if (!p.name) setNeedName({ ...p, mapsUrl: url });
        else onFound({ ...p, mapsUrl: url, address: p.address || "" });
      } catch { setMsg("Couldn't open that link. Check your connection."); }
      setBusy(false);
    })();
  }, [link]);

  function whereAmI() {
    if (!navigator.geolocation) return setMsg("Location isn't available on this device.");
    setNear("loading"); setMsg("");
    navigator.geolocation.getCurrentPosition(async (g) => {
      const { latitude: la, longitude: lo } = g.coords;
      try {
        const r = await fetch(`https://photon.komoot.io/reverse?lat=${la}&lon=${lo}&limit=20&radius=0.4&lang=en` +
          "&osm_tag=amenity:restaurant&osm_tag=amenity:cafe&osm_tag=amenity:fast_food&osm_tag=amenity:ice_cream");
        const j = await r.json();
        const seen = new Set();
        setNear((j.features || []).map((f) => ({
          id: "osm-" + f.properties.osm_type + f.properties.osm_id, name: f.properties.name,
          lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0],
          address: [f.properties.street, f.properties.district].filter(Boolean).join(", "),
        })).filter((p) => p.name && !seen.has(p.id) && seen.add(p.id))
          .map((p) => ({ ...p, m: dist(la, lo, p.lat, p.lng) })).sort((a, b) => a.m - b.m).slice(0, 15));
      } catch { setNear(null); setMsg("Couldn't load nearby places. Try the Google Maps link instead."); }
    }, () => { setNear(null); setMsg("Allow location access to see restaurants around you."); }, { enableHighAccuracy: true, timeout: 12000 });
  }

  useEffect(() => {
    if (q.trim().length < 3) { setHits([]); return; }
    const t = setTimeout(async () => {
      try {
        const r = await fetch("https://photon.komoot.io/api/?limit=8&lang=en&lat=24.71&lon=46.67&osm_tag=amenity:restaurant&osm_tag=amenity:cafe&osm_tag=amenity:fast_food&q=" + encodeURIComponent(q));
        const j = await r.json();
        setHits((j.features || []).map((f) => ({
          id: "osm-" + f.properties.osm_type + f.properties.osm_id,
          name: f.properties.name,
          address: [f.properties.street, f.properties.district || f.properties.locality, f.properties.city, f.properties.country].filter(Boolean).join(", "),
          lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0],
        })).filter((h) => h.name));
      } catch { setHits([]); }
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  if (needName) return (
    <form onSubmit={(e) => { e.preventDefault(); const n = e.target.n.value.trim(); if (n) onFound({ ...needName, name: n, address: needName.address || "",
      id: needName.id?.startsWith("n-place-") ? "n-" + slug(n) + needName.id.slice(7) : needName.id }); }}>
      <h2>What's it called?</h2>
      <p className="sub">The link had the location but not the name.</p>
      <input name="n" className="field" maxLength={60} autoFocus placeholder="Restaurant name" />
      <div className="row"><button className="btn pri">Continue</button></div>
    </form>
  );

  const Row = ({ h, extra }) => (
    <button className="tk" onClick={() => onFound(h)}>
      <span className="rk">+</span><h3>{h.name}</h3><span className="meta">{extra || h.address || " "}</span>
    </button>
  );

  return (
    <>
      <h2>Add a place</h2>
      <button className="btn pri wide" onClick={whereAmI} disabled={near === "loading"}>
        {near === "loading" ? "Finding restaurants around you…" : "📍 I'm here: rate where I am"}
      </button>
      {Array.isArray(near) && (
        <div className="list" style={{ marginTop: 10 }}>
          {near.length ? near.map((h) => <Row key={h.id} h={h} extra={Math.round(h.m) + " m away"} />)
            : <p className="sub">Nothing found right here. Use a Google Maps link below.</p>}
        </div>
      )}

      <label htmlFor="lnk" style={{ marginTop: 22 }}>Or paste a Google Maps link</label>
      <div className="paste">
        <input id="lnk" className="field" inputMode="url" placeholder="Google Maps → Share → Copy link" value={link}
          onChange={(e) => setLink(e.target.value)} />
        <button type="button" className="btn" onClick={async () => { try { setLink(await navigator.clipboard.readText()); } catch { document.getElementById("lnk").focus(); } }}>Paste</button>
      </div>
      <div className="err">{busy ? "Reading link…" : msg}</div>

      <label htmlFor="srch" style={{ marginTop: 14 }}>Or search by name</label>
      <input id="srch" className="field" type="search" placeholder="Restaurant name and city" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="list" style={{ marginTop: 10 }}>
        {hits.map((h) => <Row key={h.id} h={h} />)}
        {q.trim().length >= 3 && !hits.length && <p className="sub">No matches. The Google Maps link works for any place.</p>}
      </div>
    </>
  );
}

function PlaceSheet({ start, known, reviews, user, uname, users, wanted, onClose }) {
  const p = known || start;
  const mine = reviews.find((r) => r.uid === user.uid);
  const [mugs, setMugs] = useState(mine?.mugs || 0);
  const [dish, setDish] = useState(mine?.dish || "");
  const [note, setNote] = useState(mine?.note || "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function ensurePlace() {
    if (known) return;
    const ref = doc(db, "places", p.id);
    if (!(await getDoc(ref)).exists())
      await setDoc(ref, { name: p.name.slice(0, 80), address: (p.address || "").slice(0, 160), lat: p.lat, lng: p.lng,
        mapsUrl: /^https:\/\//.test(p.mapsUrl || "") ? p.mapsUrl : "", addedBy: user.uid, createdAt: serverTimestamp() });
  }
  const [saved, setSaved] = useState("");
  async function save(m = mugs, close = false) {
    if (!m) return setErr("Tap 1, 2 or 3 mugs");
    setBusy(true); setErr(""); setSaved("");
    try {
      await ensurePlace();
      await setDoc(doc(db, "ratings", `${p.id}_${user.uid}`), {
        placeId: p.id, uid: user.uid, mugs: m, dish: dish.trim().slice(0, 60), note: note.trim().slice(0, 140),
        updatedAt: serverTimestamp(),
      });
      if (wanted) await deleteDoc(doc(db, "users", user.uid, "wants", p.id));
      setSaved("Saved ✓");
      if (close) onClose();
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
      {(
        <>
          <h2>{p.name}</h2>
          <p className="sub">{p.address ? p.address + " · " : ""}<a target="_blank" rel="noopener noreferrer"
            href={/^https:\/\//.test(p.mapsUrl || "") ? p.mapsUrl : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.name + " " + p.lat + "," + p.lng)}`}>
            Open in Google Maps</a></p>
          {reviews.length ? (
            <><Mugs n={a} className="big" /><p className="sub">{round1(a)} mugs from {reviews.length} {reviews.length > 1 ? "friends" : "friend"}</p></>
          ) : <p className="sub">Nobody has rated this yet. Be first.</p>}

          <form onSubmit={(e) => { e.preventDefault(); save(mugs, true); }}>
            <label>Tap your mugs</label>
            <div className="pick">
              {[1, 2, 3].map((m) => (
                <button type="button" key={m} aria-label={`${m} mug${m > 1 ? "s" : ""}`} aria-pressed={mugs === m} disabled={busy} onClick={() => { setMugs(m); save(m); }}>
                  <Mugs n={m} />
                </button>
              ))}
            </div>
            <div className="ok">{saved}</div>
            <label htmlFor="dish">Best dish <span className="opt">optional</span></label>
            <input id="dish" className="field" maxLength={60} value={dish} onChange={(e) => setDish(e.target.value)} placeholder="What to order" />
            <label htmlFor="note">Verdict <span className="opt">optional</span></label>
            <input id="note" className="field" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder="One line" />
            <div className="err">{err}</div>
            <div className="row">
              <button className="btn pri" disabled={busy || !mugs}>Done</button>
              {!mugs && <button type="button" className="btn" onClick={toggleWant}>{wanted ? "★ On my list" : "☆ Want to go"}</button>}
              {mugs > 0 && <button type="button" className="btn ghost" onClick={remove}>Remove my rating</button>}
            </div>
          </form>

          {reviews.map((r) => (
            <div className="rev" key={r.uid}>
              <span className="who"><Avatar u={users[r.uid]} size={28} /><b>{r.uid === user.uid ? "You" : uname(r.uid)}</b></span><Mugs n={r.mugs} />
              {r.dish && <p>Order: {r.dish}</p>}
              {r.note && <p>“{r.note}”</p>}
            </div>
          ))}
          {!mugs && <div className="row"><button className="btn ghost" onClick={onClose}>Close</button></div>}
        </>
      )}
    </Sheet>
  );
}
