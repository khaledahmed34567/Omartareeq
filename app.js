/* =====================================================================
   Eng. Omar Tareeq — app.js
   Phase 1: Auth (email/phone/username + Google), PWA install support,
   dashboard shell, tracks/courses read, wallet transfer requests.
   Phase 2 (next): admin panel, exam engine, video progress tracking,
   forum posting, live stream embed.
   ===================================================================== */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, signOut, sendPasswordResetEmail,
  GoogleAuthProvider, signInWithPopup, updateProfile
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, setDoc, getDoc, getDocs, query, where,
  collection, serverTimestamp, addDoc, limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getStorage, ref, uploadBytes, getDownloadURL
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

/* ---------- Firebase init ---------- */
const firebaseConfig = {
  apiKey: "AIzaSyAC2RfglWsUWAY0knApyO8Enw7GvzjZbvg",
  authDomain: "omar-tareeq.firebaseapp.com",
  projectId: "omar-tareeq",
  storageBucket: "omar-tareeq.firebasestorage.app",
  messagingSenderId: "400428272159",
  appId: "1:400428272159:web:c236ea0b7e45f9bc46232a",
  measurementId: "G-ZZ1MLTMKX6"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

const TRANSFER_NUMBER = "+20 11 54940940";

/* ---------- PWA manifest (kept inline so only 3 files ship) ---------- */
(function setupManifest(){
  const manifestData = {
    name: "Eng. Omar Tareeq",
    short_name: "Omar Tareeq",
    start_url: ".",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    dir: "rtl",
    lang: "ar",
    icons: [
      { src: makeIconDataUrl(192), sizes: "192x192", type: "image/svg+xml" },
      { src: makeIconDataUrl(512), sizes: "512x512", type: "image/svg+xml" }
    ]
  };
  const blob = new Blob([JSON.stringify(manifestData)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("link");
  link.rel = "manifest";
  link.href = url;
  document.head.appendChild(link);
})();

function makeIconDataUrl(size){
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 46 46">
    <rect width="46" height="46" rx="10" fill="#ffffff"/>
    <path d="M6 34 L18 12 L23 22 L28 12 L40 34" stroke="#1d1d1f" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  </svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}
/* NOTE: for the most reliable "Add to Home Screen" prompt across all browsers,
   GitHub Pages hosting of a real manifest.json + PNG icons is recommended later;
   this inline version keeps the repo to exactly 3 files as requested. */

/* ---------- small DOM helpers ---------- */
const $ = (id) => document.getElementById(id);
const show = (el) => el.classList.remove("hidden");
const hide = (el) => el.classList.add("hidden");

let toastTimer;
function toast(msg, type=""){
  const el = $("authMsg");
  el.textContent = msg;
  el.className = "auth-msg show " + type;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

/* ================= AUTH VIEW SWITCHING ================= */
const cards = { login: $("loginCard"), signup: $("signupCard"), google: $("googleCompleteCard"), forgot: $("forgotCard") };
function showCard(name){
  Object.values(cards).forEach(hide);
  show(cards[name]);
}
$("goSignup").onclick = () => showCard("signup");
$("goLogin").onclick = () => showCard("login");
$("backToLogin").onclick = () => showCard("login");
$("forgotPassBtn").onclick = () => showCard("forgot");

/* login mode segmented control */
let loginMode = "email";
$("loginModeSeg").addEventListener("click", (e) => {
  const btn = e.target.closest(".seg-btn");
  if (!btn) return;
  [...$("loginModeSeg").children].forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  loginMode = btn.dataset.mode;
  const map = { email: "example@mail.com", phone: "01xxxxxxxxx", username: "اسم المستخدم" };
  $("loginIdentifier").placeholder = map[loginMode];
});

/* ================= USERNAME GENERATION ================= */
function slugifyUsername(base){
  return (base || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 20);
}
async function findAvailableUsername(base){
  let candidate = slugifyUsername(base) || "student";
  let attempt = candidate;
  let n = 0;
  while (await usernameTaken(attempt)) {
    n += 1;
    attempt = `${candidate}${Math.floor(100 + Math.random()*900)}${n > 5 ? n : ""}`;
  }
  return attempt;
}
async function usernameTaken(username){
  const q = query(collection(db, "users"), where("username", "==", username), limit(1));
  const snap = await getDocs(q);
  return !snap.empty;
}

let usernameCheckTimer;
$("suFirstNameEn").addEventListener("input", async () => {
  const val = slugifyUsername($("suFirstNameEn").value);
  $("suUsername").value = val;
  validateUsernameField($("suUsername"), $("usernameStatus"));
});
async function validateUsernameField(input, statusEl){
  clearTimeout(usernameCheckTimer);
  const val = slugifyUsername(input.value);
  input.value = val;
  if (!val){ statusEl.textContent = ""; return; }
  statusEl.textContent = "جارِ التحقق…";
  statusEl.className = "username-status";
  usernameCheckTimer = setTimeout(async () => {
    const taken = await usernameTaken(val);
    statusEl.textContent = taken ? "مُستخدم بالفعل" : "متاح";
    statusEl.className = "username-status " + (taken ? "taken" : "ok");
  }, 400);
}
$("suUsername").addEventListener("input", () => validateUsernameField($("suUsername"), $("usernameStatus")));
$("gcFirstNameEn").addEventListener("input", async () => {
  $("gcUsername").value = slugifyUsername($("gcFirstNameEn").value);
  validateUsernameField($("gcUsername"), $("gcUsernameStatus"));
});
$("gcUsername").addEventListener("input", () => validateUsernameField($("gcUsername"), $("gcUsernameStatus")));

/* ================= SIGNUP (email/password) ================= */
$("signupFormStep1").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fullName = $("suFullName").value.trim();
  const email = $("suEmail").value.trim();
  const phone = $("suPhone").value.trim();
  const grade = $("suGrade").value;
  const firstNameEn = $("suFirstNameEn").value.trim();
  const username = slugifyUsername($("suUsername").value);
  const password = $("suPassword").value;

  if (!fullName || !email || !phone || !grade || !firstNameEn || !username || password.length < 6){
    toast("من فضلك أكمل كل الحقول (كلمة المرور 6 أحرف على الأقل)", "error");
    return;
  }
  if (await usernameTaken(username)){
    toast("اسم المستخدم مستخدم بالفعل، جرّب اسم تاني", "error");
    return;
  }
  try{
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: fullName });
    await setDoc(doc(db, "users", cred.user.uid), {
      fullName, email, phone, grade, firstNameEn, username,
      role: "student", createdAt: serverTimestamp()
    });
    toast("تم إنشاء الحساب بنجاح", "success");
  }catch(err){
    toast(friendlyAuthError(err), "error");
  }
});

/* ================= LOGIN ================= */
$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const identifier = $("loginIdentifier").value.trim();
  const password = $("loginPassword").value;
  if (!identifier || !password){ toast("من فضلك أكمل البيانات", "error"); return; }

  try{
    let email = identifier;
    if (loginMode !== "email"){
      const field = loginMode === "phone" ? "phone" : "username";
      const q = query(collection(db, "users"), where(field, "==", identifier), limit(1));
      const snap = await getDocs(q);
      if (snap.empty){ toast("لا يوجد حساب بهذه البيانات", "error"); return; }
      email = snap.docs[0].data().email;
    }
    await signInWithEmailAndPassword(auth, email, password);
  }catch(err){
    toast(friendlyAuthError(err), "error");
  }
});

/* ================= FORGOT PASSWORD ================= */
$("forgotForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("forgotEmail").value.trim();
  try{
    await sendPasswordResetEmail(auth, email);
    toast("تم إرسال رابط تفعيل استعادة كلمة المرور على بريدك", "success");
    showCard("login");
  }catch(err){
    toast(friendlyAuthError(err), "error");
  }
});

/* ================= GOOGLE AUTH ================= */
const googleProvider = new GoogleAuthProvider();
async function handleGoogleAuth(){
  try{
    const cred = await signInWithPopup(auth, googleProvider);
    const userDoc = await getDoc(doc(db, "users", cred.user.uid));
    if (!userDoc.exists()){
      pendingGoogleUser = cred.user;
      showCard("google");
    }
  }catch(err){
    toast(friendlyAuthError(err), "error");
  }
}
$("googleLoginBtn").onclick = handleGoogleAuth;
$("googleSignupBtn").onclick = handleGoogleAuth;

let pendingGoogleUser = null;
$("googleCompleteForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!pendingGoogleUser) return;
  const phone = $("gcPhone").value.trim();
  const grade = $("gcGrade").value;
  const firstNameEn = $("gcFirstNameEn").value.trim();
  const username = slugifyUsername($("gcUsername").value);
  if (!phone || !grade || !firstNameEn || !username){
    toast("من فضلك أكمل كل الحقول", "error"); return;
  }
  if (await usernameTaken(username)){
    toast("اسم المستخدم مستخدم بالفعل", "error"); return;
  }
  await setDoc(doc(db, "users", pendingGoogleUser.uid), {
    fullName: pendingGoogleUser.displayName || firstNameEn,
    email: pendingGoogleUser.email,
    phone, grade, firstNameEn, username,
    role: "student", createdAt: serverTimestamp()
  });
  toast("مرحبًا بيك في المنصة", "success");
});

function friendlyAuthError(err){
  const code = err && err.code || "";
  const map = {
    "auth/email-already-in-use": "البريد الإلكتروني مستخدم بالفعل",
    "auth/invalid-email": "صيغة البريد الإلكتروني غير صحيحة",
    "auth/weak-password": "كلمة المرور ضعيفة جدًا",
    "auth/wrong-password": "كلمة المرور غير صحيحة",
    "auth/user-not-found": "لا يوجد حساب بهذه البيانات",
    "auth/invalid-credential": "بيانات الدخول غير صحيحة",
    "auth/too-many-requests": "محاولات كثيرة، حاول بعد شوية",
    "auth/popup-closed-by-user": "تم إغلاق نافذة جوجل قبل إتمام الدخول",
  };
  return map[code] || "حصل خطأ، حاول تاني";
}

/* ================= AUTH STATE → SHELL ================= */
onAuthStateChanged(auth, async (user) => {
  if (user){
    const userDoc = await getDoc(doc(db, "users", user.uid));
    if (!userDoc.exists()){
      // Google user mid-profile-completion — stay on auth view
      return;
    }
    currentUserData = userDoc.data();
    hide($("auth-view"));
    show($("app-shell"));
    renderHeaderUser();
    renderView("home");
  } else {
    currentUserData = null;
    show($("auth-view"));
    hide($("app-shell"));
    showCard("login");
  }
});

let currentUserData = null;

function renderHeaderUser(){
  const box = $("headerUserBox");
  box.innerHTML = `<span style="font-size:13.5px;color:var(--ink-soft)">${escapeHtml(currentUserData.fullName || "")}</span>`;
}

$("logoutBtn").onclick = () => signOut(auth);

/* ================= SIDEBAR NAV (mobile) ================= */
$("sidebarToggle").onclick = () => {
  $("sidebar").classList.add("open");
  $("sidebarScrim").classList.add("show");
};
$("sidebarScrim").onclick = closeSidebar;
function closeSidebar(){
  $("sidebar").classList.remove("open");
  $("sidebarScrim").classList.remove("show");
}

document.querySelectorAll(".side-link[data-view]").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".side-link[data-view]").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    renderView(btn.dataset.view);
    closeSidebar();
  });
});

/* ================= VIEWS ================= */
async function renderView(view){
  const el = $("contentArea");
  el.innerHTML = `<div class="empty-state">جارِ التحميل…</div>`;
  const renderers = { home, tracks, live, exams, forum, wallet };
  await (renderers[view] || home)(el);
}

function viewHeader(title, sub){
  return `<div class="view-header"><h1 class="view-title">${title}</h1><p class="view-sub">${sub}</p></div>`;
}

async function home(el){
  el.innerHTML = `
    ${viewHeader(`أهلًا، ${escapeHtml((currentUserData.fullName||"").split(" ")[0] || "")} 👋`, `الصف الدراسي: ${escapeHtml(currentUserData.grade||"")}`)}
    <div class="card-grid">
      <div class="tile" data-nav="tracks">
        <div class="tile-media">مسارات</div>
        <div class="tile-body"><p class="tile-title">تصفّح المسارات</p><p class="tile-meta">اختر مسارك التعليمي وابدأ</p></div>
      </div>
      <div class="tile" data-nav="exams">
        <div class="tile-media">اختبارات</div>
        <div class="tile-body"><p class="tile-title">الاختبارات الشاملة</p><p class="tile-meta">اختبر مستواك بتوقيت محدد</p></div>
      </div>
      <div class="tile" data-nav="wallet">
        <div class="tile-media">محفظة</div>
        <div class="tile-body"><p class="tile-title">المحفظة</p><p class="tile-meta">اشحن رصيدك واشترك في الكورسات</p></div>
      </div>
    </div>`;
  el.querySelectorAll("[data-nav]").forEach(t => t.addEventListener("click", () => {
    const v = t.dataset.nav;
    document.querySelector(`.side-link[data-view="${v}"]`)?.click();
  }));
}

async function tracks(el){
  el.innerHTML = viewHeader("المسارات", "اختر المسار المناسب لصفك الدراسي") + `<div class="card-grid" id="tracksGrid"></div>`;
  const grid = $("tracksGrid");
  try{
    const snap = await getDocs(collection(db, "tracks"));
    if (snap.empty){
      grid.outerHTML = `<div class="empty-state">لا توجد مسارات مُضافة حتى الآن</div>`;
      return;
    }
    grid.innerHTML = snap.docs.map(d => {
      const t = d.data();
      return `<div class="tile">
        <div class="tile-media">${t.imageUrl ? `<img src="${t.imageUrl}" style="width:100%;height:100%;object-fit:cover" alt="">` : "مسار"}</div>
        <div class="tile-body">
          <p class="tile-title">${escapeHtml(t.title||"")}</p>
          <p class="tile-meta">${escapeHtml(t.grade||"")} • ${t.coursesCount||0} كورس</p>
        </div>
      </div>`;
    }).join("");
  }catch(err){
    grid.outerHTML = `<div class="empty-state">تعذّر تحميل المسارات الآن</div>`;
  }
}

async function live(el){
  el.innerHTML = viewHeader("البث المباشر", "تابع البث من هنا وقت الحصة") + `<div class="empty-state">لا يوجد بث مباشر الآن — هيظهر هنا أول ما يبدأ</div>`;
}

async function exams(el){
  el.innerHTML = viewHeader("اختبارات شاملة", "اختبارات موقوتة بتاريخ بداية ونهاية محدد") + `<div class="empty-state">لا توجد اختبارات متاحة حاليًا</div>`;
}

async function forum(el){
  el.innerHTML = viewHeader("المنتدى", "للمشتركين فقط") + `<div class="empty-state">المنتدى قيد الإعداد — قريبًا</div>`;
}

async function wallet(el){
  el.innerHTML = `
    ${viewHeader("المحفظة", "اشحن رصيدك بالتحويل ثم ارفع صورة إثبات التحويل")}
    <div class="panel">
      <p style="color:var(--ink-soft);font-size:13px;margin:0 0 4px">الرصيد الحالي</p>
      <div class="wallet-balance">${(currentUserData.walletBalance || 0)} ج.م</div>
    </div>
    <div class="panel">
      <p style="font-weight:600;margin:0 0 4px">حوّل على الرقم التالي</p>
      <p style="color:var(--ink-soft);font-size:13px;margin:0">فودافون كاش / انستاباي — نسخة عادية</p>
      <div class="transfer-box">
        <span class="transfer-num">${TRANSFER_NUMBER}</span>
        <button class="copy-btn" id="copyNumBtn">نسخ</button>
      </div>
      <label class="upload-box" id="uploadBox">
        <input type="file" id="proofInput" accept="image/*" style="display:none" />
        <span id="uploadLabel">اضغط لرفع صورة التحويل</span>
      </label>
      <button class="primary-btn" id="submitProofBtn" style="margin-top:14px" disabled>إرسال طلب الشحن</button>
    </div>
    <div class="panel">
      <p style="font-weight:600;margin:0 0 10px">طلباتي</p>
      <div id="myRequests" class="empty-state">جارِ التحميل…</div>
    </div>`;

  $("copyNumBtn").onclick = () => {
    navigator.clipboard.writeText(TRANSFER_NUMBER);
    toast("تم نسخ الرقم", "success");
  };

  let proofFile = null;
  $("proofInput").addEventListener("change", (e) => {
    proofFile = e.target.files[0];
    $("uploadLabel").textContent = proofFile ? proofFile.name : "اضغط لرفع صورة التحويل";
    $("submitProofBtn").disabled = !proofFile;
  });

  $("submitProofBtn").onclick = async () => {
    if (!proofFile) return;
    $("submitProofBtn").disabled = true;
    $("submitProofBtn").textContent = "جارِ الإرسال…";
    try{
      const path = `walletProofs/${auth.currentUser.uid}/${Date.now()}_${proofFile.name}`;
      const fileRef = ref(storage, path);
      await uploadBytes(fileRef, proofFile);
      const url = await getDownloadURL(fileRef);
      await addDoc(collection(db, "walletRequests"), {
        userId: auth.currentUser.uid,
        userName: currentUserData.fullName,
        proofUrl: url,
        status: "pending",
        createdAt: serverTimestamp()
      });
      toast("تم إرسال طلب الشحن، هيتراجع من فريق الإدارة", "success");
      wallet(el);
    }catch(err){
      toast("حصل خطأ أثناء الإرسال، حاول تاني", "error");
      $("submitProofBtn").disabled = false;
      $("submitProofBtn").textContent = "إرسال طلب الشحن";
    }
  };

  try{
    const q = query(collection(db, "walletRequests"), where("userId", "==", auth.currentUser.uid));
    const snap = await getDocs(q);
    const box = $("myRequests");
    if (snap.empty){
      box.textContent = "لا توجد طلبات سابقة";
    } else {
      const statusAr = { pending: "قيد المراجعة", approved: "تم القبول", rejected: "مرفوض" };
      box.outerHTML = `<div>${snap.docs.map(d => {
        const r = d.data();
        return `<div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--line);font-size:13.5px">
          <span>طلب شحن</span><span style="color:var(--ink-soft)">${statusAr[r.status]||r.status}</span>
        </div>`;
      }).join("")}</div>`;
    }
  }catch(err){ /* silent */ }
}

function escapeHtml(str){
  return (str||"").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
