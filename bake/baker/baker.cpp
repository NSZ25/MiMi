// 빛을 구운 방: 직접 짠 라이트맵 굽기 프로그램 (블렌더 대신)
// 한 칸(텍셀)마다 반구로 광선을 쏘아 햇빛, 하늘빛, 튕긴 빛을 모두 더함 (경로 추적).
// 햇빛 / 하늘빛 / 튕긴 빛을 따로 계산해서 따로도 저장함.
//
// 빌드: g++ -O3 -march=native -std=c++17 -pthread baker.cpp -o baker
// 실행: ./baker <geo 폴더> <출력 폴더> <그룹 이름> <크기> <샘플 수> [튕김 수]
//   그룹: Near(방 안), Far(마당), Paper(창호지: 눈에 보이는 빛 / 종이 평균색)
// 출력: <그룹>_sun.f32 <그룹>_sky.f32 <그룹>_bounce.f32 <그룹>.f32 (모두 합친 것), float RGB, 위쪽 줄부터
//
// 빛 설정은 블렌더 판(src/build.py)과 같게 맞춤:
//   해: 세기 9, 색 (1, 0.74, 0.48), 지름 0.8도, 고도 0.36rad, 방위 (-0.48, 0.88)
//   하늘: 아래~고도 0.5 는 (1, 0.82, 0.62), 0.85 위는 (0.32, 0.52, 0.95), 세기 1.1
//   창호지: 16% 그대로 통과, 나머지 중 55% 뒤로 비침, 45% 앞으로 반사
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <cmath>
#include <cstring>
#include <vector>
#include <string>
#include <thread>
#include <atomic>
#include <algorithm>
#include <fstream>
#include <sstream>
#include <chrono>

struct V { float x, y, z; };
static inline V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static inline V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static inline V operator*(V a, float s) { return {a.x * s, a.y * s, a.z * s}; }
static inline V mul(V a, V b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static inline V norm(V a) { float l = std::sqrt(dot(a, a)); return l > 0 ? a * (1.0f / l) : V{0, 1, 0}; }
static inline float maxc(V a) { return std::max(a.x, std::max(a.y, a.z)); }

struct Tri { V p[3]; V n[3]; float lu[3], lv[3]; int g, m; V ng; };
struct Mat { V albedo; bool paper; };
std::vector<Tri> tris;
std::vector<Mat> mats;
bool isPaperTri(int t) { return mats[tris[t].m].paper; }

// ---------------- BVH ----------------
struct Box { V lo{1e30f, 1e30f, 1e30f}, hi{-1e30f, -1e30f, -1e30f};
  void add(V p) { lo = {std::min(lo.x, p.x), std::min(lo.y, p.y), std::min(lo.z, p.z)}; hi = {std::max(hi.x, p.x), std::max(hi.y, p.y), std::max(hi.z, p.z)}; }
  void add(const Box& b) { add(b.lo); add(b.hi); }
  float area() const { V d = hi - lo; return d.x < 0 ? 0 : 2 * (d.x * d.y + d.y * d.z + d.z * d.x); } };
struct Node { Box b; int left, right, start, count; };
std::vector<Node> nodes; std::vector<int> idx; std::vector<Box> tb; std::vector<V> tc;
int build(int s, int e) {
  Node nd; for (int i = s; i < e; i++) nd.b.add(tb[idx[i]]);
  nd.start = s; nd.count = e - s; nd.left = nd.right = -1;
  int me = (int)nodes.size(); nodes.push_back(nd);
  if (e - s <= 4) return me;
  Box cb; for (int i = s; i < e; i++) cb.add(tc[idx[i]]);
  float bestC = 1e30f; int bestAx = -1; float bestSplit = 0;
  const int NB = 16;
  for (int ax = 0; ax < 3; ax++) {
    float lo = (&cb.lo.x)[ax], hi = (&cb.hi.x)[ax]; if (hi - lo < 1e-6f) continue;
    Box bb[NB]; int cnt[NB] = {0};
    for (int i = s; i < e; i++) { int k = std::min(NB - 1, (int)(NB * ((&tc[idx[i]].x)[ax] - lo) / (hi - lo))); bb[k].add(tb[idx[i]]); cnt[k]++; }
    for (int k = 1; k < NB; k++) {
      Box L, R; int nl = 0, nr = 0;
      for (int j = 0; j < k; j++) { if (cnt[j]) L.add(bb[j]); nl += cnt[j]; }
      for (int j = k; j < NB; j++) { if (cnt[j]) R.add(bb[j]); nr += cnt[j]; }
      if (!nl || !nr) continue;
      float c = L.area() * nl + R.area() * nr;
      if (c < bestC) { bestC = c; bestAx = ax; bestSplit = lo + (hi - lo) * k / NB; }
    }
  }
  int mid;
  if (bestAx < 0) mid = (s + e) / 2;
  else {
    mid = (int)(std::partition(idx.begin() + s, idx.begin() + e, [&](int t) { return (&tc[t].x)[bestAx] < bestSplit; }) - idx.begin());
    if (mid == s || mid == e) mid = (s + e) / 2;
  }
  int l = build(s, mid), r = build(mid, e);
  nodes[me].left = l; nodes[me].right = r; nodes[me].count = 0;
  return me;
}
static inline bool hitBox(const Box& b, V o, V inv, float tmax) {
  float t0 = 0, t1 = tmax;
  for (int a = 0; a < 3; a++) {
    float n = ((&b.lo.x)[a] - (&o.x)[a]) * (&inv.x)[a], f = ((&b.hi.x)[a] - (&o.x)[a]) * (&inv.x)[a];
    if (n > f) std::swap(n, f); t0 = std::max(t0, n); t1 = std::min(t1, f); if (t0 > t1) return false;
  }
  return true;
}
static inline bool hitTri(const Tri& T, V o, V d, float& t, float& u, float& v) {
  V e1 = T.p[1] - T.p[0], e2 = T.p[2] - T.p[0], pv = cross(d, e2); float det = dot(e1, pv);
  if (std::fabs(det) < 1e-12f) return false;
  float id = 1.0f / det; V tv = o - T.p[0]; u = dot(tv, pv) * id; if (u < 0 || u > 1) return false;
  V qv = cross(tv, e1); v = dot(d, qv) * id; if (v < 0 || u + v > 1) return false;
  t = dot(e2, qv) * id; return t > 1e-4f;
}
static inline float nearBox(const Box& b, V o, V inv, float tmax) {
  float t0 = 0, t1 = tmax;
  for (int a = 0; a < 3; a++) { float n = ((&b.lo.x)[a] - (&o.x)[a]) * (&inv.x)[a], f = ((&b.hi.x)[a] - (&o.x)[a]) * (&inv.x)[a]; if (n > f) std::swap(n, f); t0 = std::max(t0, n); t1 = std::min(t1, f); }
  return t0 > t1 ? 1e30f : t0;
}
struct Hit { float t; int tri; float u, v; };
bool traceRaw(V o, V d, float tmax, Hit& h);
struct Mat; extern std::vector<Mat> mats;
bool isPaperTri(int t);
// 창호지는 안팎 두 겹(1.6mm)이라, 광선 출발점 6mm 안의 종이는 같은 한 장으로 보고 건너뜀
bool trace(V o, V d, float tmax, Hit& h) {
  for (int k = 0; k < 4; k++) {
    if (!traceRaw(o, d, tmax, h)) return false;
    if (h.t > 0.006f || !isPaperTri(h.tri)) return true;
    o = o + d * (h.t + 1e-4f); tmax -= h.t;
  }
  return traceRaw(o, d, tmax, h);
}
bool traceRaw(V o, V d, float tmax, Hit& h) {
  V inv = {1.0f / (std::fabs(d.x) > 1e-12f ? d.x : 1e-12f), 1.0f / (std::fabs(d.y) > 1e-12f ? d.y : 1e-12f), 1.0f / (std::fabs(d.z) > 1e-12f ? d.z : 1e-12f)};
  int st[64]; int sp = 0; st[sp++] = 0; h.t = tmax; h.tri = -1;
  while (sp) {
    const Node& n = nodes[st[--sp]];
    if (!hitBox(n.b, o, inv, h.t)) continue;
    if (n.count) {
      for (int i = n.start; i < n.start + n.count; i++) { float t, u, v; if (hitTri(tris[idx[i]], o, d, t, u, v) && t < h.t) { h.t = t; h.tri = idx[i]; h.u = u; h.v = v; } }
    } else {   // 가까운 쪽부터 (먼 쪽은 나중에, 이미 더 가까운 걸 맞혔으면 건너뜀)
      float a = nearBox(nodes[n.left].b, o, inv, h.t), b = nearBox(nodes[n.right].b, o, inv, h.t);
      if (a <= b) { if (b < 1e29f) st[sp++] = n.right; if (a < 1e29f) st[sp++] = n.left; } else { if (a < 1e29f) st[sp++] = n.left; if (b < 1e29f) st[sp++] = n.right; }
    }
  }
  return h.tri >= 0;
}
// 막히는지만 보는 광선 (그림자용): 불투명한 것 하나라도 맞으면 끝
bool blocked(V o, V d, float tmax) {
  V inv = {1.0f / (std::fabs(d.x) > 1e-12f ? d.x : 1e-12f), 1.0f / (std::fabs(d.y) > 1e-12f ? d.y : 1e-12f), 1.0f / (std::fabs(d.z) > 1e-12f ? d.z : 1e-12f)};
  int st[64]; int sp = 0; st[sp++] = 0;
  while (sp) {
    const Node& n = nodes[st[--sp]]; if (!hitBox(n.b, o, inv, tmax)) continue;
    if (n.count) { for (int i = n.start; i < n.start + n.count; i++) { float t, u, v; if (hitTri(tris[idx[i]], o, d, t, u, v) && t < tmax && !isPaperTri(idx[i])) return true; } }
    else { st[sp++] = n.left; st[sp++] = n.right; }
  }
  return false;
}

// ---------------- 빛 ----------------
V SUN_DIR, SUN_COL; float SUN_STR = 9.0f, SUN_COS;
const float PAPER_T = 0.16f, PAPER_TL = 0.55f;
int SKY5 = 0;   // 1: 6판 하늘 (맑은 푸른 하늘 + 해 둘레 금빛). 0: 4판까지의 블렌더 하늘
V sky(V d) {
  if (SKY5) {   // 페이지(index.html)의 하늘 셰이더와 같은 식
    float y = d.y;
    if (y < 0) { float g = std::min(1.0f, -y * 6.0f); V h = {0.80f, 0.84f, 0.92f}; V gr = {0.30f, 0.28f, 0.25f}; return (h * (1 - g) + gr * g) * 0.75f; }
    float t = std::pow(y, 0.45f);
    V hor = {0.80f, 0.84f, 0.92f}, zen = {0.20f, 0.38f, 0.85f};
    V c = (hor * (1 - t) + zen * t) * 0.75f;
    float s = std::max(0.0f, dot(d, SUN_DIR));
    float glow = 0.9f * std::pow(s, 10.0f) + 0.25f * std::pow(s, 3.0f);
    c = c + V{1.0f, 0.70f, 0.42f} * glow * (1.0f - 0.6f * t);
    return c;
  }
  float z = d.y; float t = std::min(1.0f, std::max(0.0f, (z - 0.5f) / 0.35f));
  V a = {1.0f, 0.82f, 0.62f}, b = {0.32f, 0.52f, 0.95f};
  return (a * (1 - t) + b * t) * 1.1f;
}
struct Rng { uint64_t s; explicit Rng(uint64_t x) : s(x * 0x9E3779B97F4A7C15ull + 1) {} float f() { s ^= s << 13; s ^= s >> 7; s ^= s << 17; return (s >> 40) * (1.0f / 16777216.0f); } };
static inline void basis(V n, V& t, V& b) { t = norm(std::fabs(n.y) < 0.9f ? cross(n, V{0, 1, 0}) : cross(n, V{1, 0, 0})); b = cross(n, t); }
static inline V cosDir(V n, Rng& r) { float u = r.f(), v = r.f(); float ph = 6.2831853f * u, rr = std::sqrt(v); V t, b; basis(n, t, b); return norm(t * (rr * std::cos(ph)) + b * (rr * std::sin(ph)) + n * std::sqrt(std::max(0.0f, 1 - v))); }
static inline V sunSample(Rng& r) {   // 해 원반 안의 한 방향
  float u = r.f(), v = r.f(); float c = 1 - u * (1 - SUN_COS), s = std::sqrt(std::max(0.0f, 1 - c * c)), ph = 6.2831853f * v;
  V t, b; basis(SUN_DIR, t, b); return norm(t * (s * std::cos(ph)) + b * (s * std::sin(ph)) + SUN_DIR * c);
}
// 해까지 막힘 없는 정도 (창호지는 16%씩 통과)
float sunVis(V p, V l) {
  if (blocked(p, l, 1e4f)) return 0.0f;
  float tr = 1.0f; V o = p;
  for (int k = 0; k < 8; k++) {
    Hit h; if (!trace(o, l, 1e4f, h)) return tr;
    const Tri& T = tris[h.tri]; if (!mats[T.m].paper) return 0.0f;
    tr *= PAPER_T; if (tr < 1e-3f) return 0.0f; o = o + l * (h.t + 1e-4f);
  }
  return tr;
}
// 7판: 등불 (안돈·촛불·초롱·화로). lamps.txt 한 줄에 하나: x y z 반지름 비울거리 세기 r g b
struct Lamp { V p; float r, clear, i; V c; }; std::vector<Lamp> lamps;
V lampLight(V p, V n, Rng& r) {   // 들어오는 빛 E/pi. 센 등불을 더 자주 골라 광선 하나만 쏨
  float w[64], tot = 0; int N = std::min<int>(64, (int)lamps.size());
  for (int k = 0; k < N; k++) { V d = lamps[k].p - p; float d2 = dot(d, d); w[k] = d2 > 64.0f ? 0.0f : lamps[k].i * std::max(0.0f, dot(n, d) / std::sqrt(d2) + 0.05f) / std::max(0.02f, d2); tot += w[k]; }
  if (tot < 2e-4f) return {0, 0, 0};
  float x = r.f() * tot; int k = 0; while (k < N - 1 && x >= w[k]) { x -= w[k]; k++; } if (w[k] <= 0) return {0, 0, 0};
  const Lamp& L = lamps[k]; V q = L.p + norm(V{r.f() * 2 - 1, r.f() * 2 - 1, r.f() * 2 - 1}) * L.r, d = q - p; float d2 = dot(d, d), l = std::sqrt(d2); d = d * (1.0f / l);
  float c = dot(n, d); if (c <= 0) return {0, 0, 0}; if (l > L.clear && blocked(p, d, l - L.clear)) return {0, 0, 0};
  return L.c * (L.i * c / std::max(0.02f, d2) / 3.14159265f * tot / w[k]);
}
static inline V shadeNormal(const Tri& T, float u, float v) { return norm(T.n[0] * (1 - u - v) + T.n[1] * u + T.n[2] * v); }

// 점 p (면 방향 n) 에 들어오는 빛을 반구 한 방향으로 추정: 결과는 E/pi 를 세 갈래로
struct Split { V sun{0, 0, 0}, sky{0, 0, 0}, bounce{0, 0, 0}; int back = 0; };   // back: 첫 광선이 물건 '속'을 본 횟수 (파묻힌 자리 찾기)
int MAXB = 5;
int SUN_OPEN = 1;   // 0: 첫 지점에 막힘 없이 바로 오는 햇빛은 빼고 구움 (페이지가 그림자 지도로 실시간 그림), 창호지를 거쳐 온 햇빛만 남김
void gather(V p, V n, Rng& r, Split& out, bool firstSun = true) {
  // 첫 지점의 햇빛 (직접)
  if (firstSun) { V l = sunSample(r); float c = dot(n, l); if (c > 0) { float vis = sunVis(p + n * 2e-4f, l); if (!SUN_OPEN && vis > 0.999f) vis = 0.0f; out.sun = out.sun + SUN_COL * (SUN_STR * c * vis / 3.14159265f); } }
  if (!lamps.empty()) out.bounce = out.bounce + lampLight(p + n * 2e-4f, n, r);
  V o = p + n * 2e-4f, d = cosDir(n, r), thr = {1, 1, 1}; int passes = 0;
  for (int b = 0; b <= MAXB; b++) {
    Hit h;
    if (!trace(o, d, 1e4f, h)) { V s = mul(thr, sky(d)); if (b == 0) out.sky = out.sky + s; else out.bounce = out.bounce + s; return; }
    const Tri& T = tris[h.tri]; const Mat& M = mats[T.m];
    V x = o + d * h.t; V sn = shadeNormal(T, h.u, h.v); V gn = T.ng;
    if (b == 0 && !M.paper && dot(gn, d) > 0 && h.t < 0.5f) out.back++;
    if (dot(gn, d) > 0) { gn = gn * -1.0f; sn = sn * -1.0f; }   // 뒷면에서 맞았으면 뒤집어서 (블렌더처럼 양면)
    if (M.paper) {
      float q = r.f();
      if (q < PAPER_T && passes < 4) { o = x + d * 2e-4f; b--; passes++; continue; }   // 그대로 통과 (튕김으로 안 셈)
      bool through = r.f() < PAPER_TL;
      V side = through ? sn * -1.0f : sn;
      thr = mul(thr, M.albedo);
      V l = sunSample(r); float c = dot(side, l);
      if (c > 0) { float vis = sunVis(x + side * 2e-4f, l); V add = mul(thr, SUN_COL) * (SUN_STR * c * vis / 3.14159265f); add = add * (1.0f / std::max(1.0f, maxc(add) / 3.0f)); out.bounce = out.bounce + add; }
      o = x + side * 2e-4f; d = cosDir(side, r);
    } else {
      thr = mul(thr, M.albedo);
      V l = sunSample(r); float c = dot(sn, l);
      if (c > 0) { float vis = sunVis(x + gn * 2e-4f, l); V add = mul(thr, SUN_COL) * (SUN_STR * c * vis / 3.14159265f); add = add * (1.0f / std::max(1.0f, maxc(add) / 3.0f)); out.bounce = out.bounce + add; }
      if (!lamps.empty()) { V add = mul(thr, lampLight(x + gn * 2e-4f, sn, r)); add = add * (1.0f / std::max(1.0f, maxc(add) / 1.5f)); out.bounce = out.bounce + add; }
      o = x + gn * 2e-4f; d = cosDir(sn, r);
    }
    if (b >= 2) { float pr = std::min(0.95f, maxc(thr)); if (r.f() > pr) return; thr = thr * (1.0f / pr); }
  }
}

// ---------------- 읽기 / 굽기 ----------------
int main(int argc, char** argv) {
  if (argc < 6) { fprintf(stderr, "usage: baker geo_dir out_dir group size spp [bounces]\n"); return 1; }
  std::string gd = argv[1], od = argv[2], group = argv[3]; int S = atoi(argv[4]), SPP = atoi(argv[5]); if (argc > 6) MAXB = atoi(argv[6]);
  // 환경 변수: SKY5=1 (6판 하늘), SUN_OPEN=0 (막힘 없는 직접 햇빛 빼기, 창호지 그룹은 상관없이 다 구움), SUN_STR=세기
  if (getenv("SKY5")) SKY5 = atoi(getenv("SKY5"));
  if (getenv("SUN_OPEN") && group != "Paper" && group != "MP") SUN_OPEN = atoi(getenv("SUN_OPEN"));
  if (getenv("SUN_STR")) SUN_STR = (float)atof(getenv("SUN_STR"));
  // 재질 (geo.json 에서 albedo, paper 만 읽음: 간단한 파서)
  { std::ifstream f(gd + "/geo.json"); std::stringstream ss; ss << f.rdbuf(); std::string s = ss.str();
    size_t p = s.find("\"mats\"");
    while ((p = s.find("\"albedo\"", p)) != std::string::npos) {
      Mat m; size_t a = s.find('[', p); sscanf(s.c_str() + a + 1, "%f , %f , %f", &m.albedo.x, &m.albedo.y, &m.albedo.z);
      size_t q = s.find("\"paper\"", a); m.paper = s.compare(s.find(':', q) + 2, 4, "true") == 0; mats.push_back(m); p = q; } }
  std::vector<std::string> groups = {"Near", "Paper", "Far", "Shell", "M", "MP", "X"};
  { std::ifstream f(gd + "/lamps.txt"); Lamp L; while (f >> L.p.x >> L.p.y >> L.p.z >> L.r >> L.clear >> L.i >> L.c.x >> L.c.y >> L.c.z) lamps.push_back(L); }
  int G = (int)(std::find(groups.begin(), groups.end(), group) - groups.begin());
  { FILE* f = fopen((gd + "/geo.bin").c_str(), "rb"); int n; fread(&n, 4, 1, f); tris.resize(n);
    for (int i = 0; i < n; i++) { Tri& T = tris[i]; fread(&T.g, 4, 1, f); fread(&T.m, 4, 1, f);
      for (int k = 0; k < 3; k++) { float b[10]; fread(b, 4, 10, f); T.p[k] = {b[0], b[1], b[2]}; T.n[k] = {b[3], b[4], b[5]}; T.lu[k] = b[6]; T.lv[k] = b[7]; }
      T.ng = norm(cross(T.p[1] - T.p[0], T.p[2] - T.p[0])); }
    fclose(f); }
  printf("tris %zu mats %zu group %s size %d spp %d bounces %d\n", tris.size(), mats.size(), group.c_str(), S, SPP, MAXB);
  { V a = norm(V{-0.48f, 0, 0.88f}); float el = 0.36f; SUN_DIR = norm(V{a.x * std::cos(el), std::sin(el), a.z * std::cos(el)});
    SUN_COL = {1.0f, 0.74f, 0.48f}; SUN_COS = std::cos(0.4f * 3.14159265f / 180.0f); }
  idx.resize(tris.size()); tb.resize(tris.size()); tc.resize(tris.size());
  for (size_t i = 0; i < tris.size(); i++) { idx[i] = (int)i; Box b; for (int k = 0; k < 3; k++) b.add(tris[i].p[k]); tb[i] = b; tc[i] = (b.lo + b.hi) * 0.5f; }
  nodes.reserve(tris.size() * 2); build(0, (int)tris.size());
  // 텍셀마다 위치·법선 (라이트맵 좌표에서 삼각형을 칠함)
  struct Texel { V p, n; int tri; };
  std::vector<int> owner((size_t)S * S, -1); std::vector<Texel> tex;
  for (size_t ti = 0; ti < tris.size(); ti++) {
    const Tri& T = tris[ti]; if (T.g != G) continue;
    float x[3], y[3]; for (int k = 0; k < 3; k++) { x[k] = T.lu[k] * S - 0.5f; y[k] = (1 - T.lv[k]) * S - 0.5f; }
    int x0 = std::max(0, (int)std::floor(std::min({x[0], x[1], x[2]})) - 1), x1 = std::min(S - 1, (int)std::ceil(std::max({x[0], x[1], x[2]})) + 1);
    int y0 = std::max(0, (int)std::floor(std::min({y[0], y[1], y[2]})) - 1), y1 = std::min(S - 1, (int)std::ceil(std::max({y[0], y[1], y[2]})) + 1);
    float den = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2]); if (std::fabs(den) < 1e-12f) continue;
    for (int py = y0; py <= y1; py++) for (int px = x0; px <= x1; px++) {
      float a = ((y[1] - y[2]) * (px - x[2]) + (x[2] - x[1]) * (py - y[2])) / den, b = ((y[2] - y[0]) * (px - x[2]) + (x[0] - x[2]) * (py - y[2])) / den, c = 1 - a - b;
      const float E = -0.02f;   // 가장자리 텍셀도 조금 포함
      if (a < E || b < E || c < E) continue;
      a = std::max(0.0f, a); b = std::max(0.0f, b); c = std::max(0.0f, c); float s = a + b + c; a /= s; b /= s; c /= s;
      size_t id = (size_t)py * S + px;
      Texel t; t.p = T.p[0] * a + T.p[1] * b + T.p[2] * c; t.n = norm(T.n[0] * a + T.n[1] * b + T.n[2] * c); t.tri = (int)ti;
      if (dot(t.n, T.ng) < 0) t.n = T.ng;
      if (owner[id] < 0) { owner[id] = (int)tex.size(); tex.push_back(t); }
    }
  }
  printf("texels %zu (%.1f%% of atlas)\n", tex.size(), 100.0 * tex.size() / ((double)S * S));
  std::vector<Split> res(tex.size());
  std::atomic<size_t> next{0}; auto t0 = std::chrono::steady_clock::now();
  bool isPaper = (group == "Paper" || group == "MP"); bool chk = (group == "M" || group == "X"); std::vector<char> bad(tex.size(), 0);
  auto work = [&]() {
    for (;;) {
      size_t i0 = next.fetch_add(256); if (i0 >= tex.size()) return;
      for (size_t i = i0; i < std::min(tex.size(), i0 + 256); i++) {
        Rng r(i * 7919 + 13); Split acc; const Texel& T = tex[i]; const Mat& M = mats[tris[T.tri].m];
        for (int s = 0; s < SPP; s++) {
          if (!isPaper) { gather(T.p, T.n, r, acc); continue; }
          // 창호지: 정면에서 본 빛 = 16% 뒤쪽 그대로 + 84% x (45% 앞 반사 + 55% 뒤에서 비침), 종이색으로 나눈 값
          float q = r.f();
          if (q < PAPER_T) {
            // 뒤쪽 그대로 보이는 빛 (종이색으로 나눔)
            V o = T.p - T.n * 2e-4f, d = T.n * -1.0f; Hit h; V a = M.albedo; V inva = {1.0f / std::max(0.05f, a.x), 1.0f / std::max(0.05f, a.y), 1.0f / std::max(0.05f, a.z)};
            if (!trace(o, d, 1e4f, h)) acc.sky = acc.sky + mul(sky(d), inva);
            else { const Tri& H = tris[h.tri]; V x = o + d * h.t; V gn = H.ng; if (dot(gn, d) > 0) gn = gn * -1.0f;
              Split tmp; gather(x, gn, r, tmp); V sum = mul(tmp.sun + tmp.sky + tmp.bounce, mats[H.m].albedo); acc.bounce = acc.bounce + mul(sum, inva); }
          } else if (r.f() < PAPER_TL) { Split tmp; gather(T.p - T.n * 4e-4f, T.n * -1.0f, r, tmp); acc.sun = acc.sun + tmp.sun; acc.sky = acc.sky + tmp.sky; acc.bounce = acc.bounce + tmp.bounce; }
          else { Split tmp; gather(T.p, T.n, r, tmp); acc.sun = acc.sun + tmp.sun; acc.sky = acc.sky + tmp.sky; acc.bounce = acc.bounce + tmp.bounce; }
        }
        if (chk && acc.back > SPP * 0.35f) bad[i] = 1;   // 다른 물건 속에 파묻힌 칸: 버리고 이웃 값으로 채움 (가장자리에 검은 때가 끼지 않게)
        float k = 1.0f / SPP; res[i] = {acc.sun * k, acc.sky * k, acc.bounce * k};
      }
      size_t dn = std::min(tex.size(), i0 + 256);
      if ((i0 / 256) % 400 == 0) { double el = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count(); printf("  %.1f%%  %.0fs\n", 100.0 * dn / tex.size(), el); fflush(stdout); }
    }
  };
  unsigned NT = std::max(1u, std::thread::hardware_concurrency()); std::vector<std::thread> th; for (unsigned i = 0; i < NT; i++) th.emplace_back(work); for (auto& t : th) t.join();
  double el = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count(); printf("done in %.0fs\n", el);
  { // 파묻힌 칸: 같은 면의 멀쩡한 이웃 값으로 채움 (남의 조각 값이 묻어 오지 않게 자리·방향을 봄). 끝까지 못 채우면 제 값 그대로
    size_t n = 0; for (char c : bad) n += c; printf("buried %zu\n", n);
    for (int it = 0; it < 60 && n; it++) { std::vector<std::pair<int, Split>> fix;
      for (int y = 0; y < S; y++) for (int x = 0; x < S; x++) { int o = owner[(size_t)y * S + x]; if (o < 0 || !bad[o]) continue; Split a; int c = 0;
        for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) { int xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= S || yy >= S) continue; int q = owner[(size_t)yy * S + xx]; if (q < 0 || bad[q]) continue;
          V d = tex[q].p - tex[o].p; if (dot(d, d) > 0.02f || dot(tex[q].n, tex[o].n) < 0.8f || std::fabs(dot(d, tex[o].n)) > 0.01f) continue; a.sun = a.sun + res[q].sun; a.sky = a.sky + res[q].sky; a.bounce = a.bounce + res[q].bounce; c++; }
        if (c) { float k = 1.0f / c; fix.push_back({o, {a.sun * k, a.sky * k, a.bounce * k}}); } }
      if (fix.empty()) break; for (auto& f : fix) { res[f.first] = f.second; bad[f.first] = 0; } } }
  // 빈 칸을 이웃 값으로 채움 (가장자리 번짐 막기, 6칸)
  std::vector<float> out[4]; for (auto& o : out) o.assign((size_t)S * S * 3, 0.0f);
  std::vector<char> filled((size_t)S * S, 0);
  for (size_t id = 0; id < (size_t)S * S; id++) if (owner[id] >= 0) { const Split& sp = res[owner[id]]; V all = sp.sun + sp.sky + sp.bounce; V vs[4] = {sp.sun, sp.sky, sp.bounce, all};
    for (int c = 0; c < 4; c++) { out[c][id * 3] = vs[c].x; out[c][id * 3 + 1] = vs[c].y; out[c][id * 3 + 2] = vs[c].z; } filled[id] = 1; }
  for (int it = 0; it < 6; it++) { std::vector<char> nf = filled;
    for (int y = 0; y < S; y++) for (int x = 0; x < S; x++) { size_t id = (size_t)y * S + x; if (filled[id]) continue;
      float acc[4][3] = {{0}}; int n = 0;
      for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) { int xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= S || yy >= S) continue; size_t j = (size_t)yy * S + xx; if (!filled[j]) continue; n++;
        for (int c = 0; c < 4; c++) for (int k = 0; k < 3; k++) acc[c][k] += out[c][j * 3 + k]; }
      if (n) { for (int c = 0; c < 4; c++) for (int k = 0; k < 3; k++) out[c][id * 3 + k] = acc[c][k] / n; nf[id] = 1; } }
    filled = nf; }
  { std::vector<float> pp((size_t)S * S * 4, 0.0f), nn((size_t)S * S * 3, 0.0f);   // 노이즈 제거용: 텍셀 자리(xyz + 있음 표시)와 법선
    for (size_t id = 0; id < (size_t)S * S; id++) if (owner[id] >= 0) { const Texel& t = tex[owner[id]]; pp[id * 4] = t.p.x; pp[id * 4 + 1] = t.p.y; pp[id * 4 + 2] = t.p.z; pp[id * 4 + 3] = 1; nn[id * 3] = t.n.x; nn[id * 3 + 1] = t.n.y; nn[id * 3 + 2] = t.n.z; }
    FILE* f = fopen((od + "/" + group + "_pos.f32").c_str(), "wb"); fwrite(pp.data(), 4, pp.size(), f); fclose(f);
    f = fopen((od + "/" + group + "_nrm.f32").c_str(), "wb"); fwrite(nn.data(), 4, nn.size(), f); fclose(f); }
  const char* nm[4] = {"_sun", "_sky", "_bounce", ""};
  for (int c = 0; c < 4; c++) { FILE* f = fopen((od + "/" + group + nm[c] + ".f32").c_str(), "wb"); fwrite(out[c].data(), 4, out[c].size(), f); fclose(f); }
  printf("wrote %s\n", group.c_str());
  return 0;
}
