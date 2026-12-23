/* 빛 그림 노이즈 제거 (블렌더 OIDN 대신): 가장자리를 지키는 à-trous 흐림 5번
   - 같은 자리(3D)·같은 방향(법선)·비슷한 밝기인 텍셀끼리만 섞음 → 다른 면, 그림자 경계로 번지지 않음
   빌드: gcc -O3 -march=native -ffast-math baker/denoise.c -o denoise -lm
   실행: ./denoise <폴더> <그룹> <크기> [세기] [반복 = 5, 한 번마다 번지는 거리 두 배]   입력 <그룹>.f32 <그룹>_pos.f32 <그룹>_nrm.f32 → 출력 <그룹>_dn.f32 */
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
static float *rd(const char *p, size_t n) { FILE *f = fopen(p, "rb"); if (!f) { perror(p); exit(1); } float *b = malloc(n * 4); if (fread(b, 4, n, f) != n) { fprintf(stderr, "short %s\n", p); exit(1); } fclose(f); return b; }
int main(int c, char **v) {
  if (c < 4) { fprintf(stderr, "usage\n"); return 1; }
  const char *d = v[1], *g = v[2]; int S = atoi(v[3]); float K = c > 4 ? atof(v[4]) : 1.0f; int IT = c > 5 ? atoi(v[5]) : 5;
  char p[512]; size_t N = (size_t)S * S;
  snprintf(p, 512, "%s/%s.f32", d, g); float *L = rd(p, N * 3);
  snprintf(p, 512, "%s/%s_pos.f32", d, g); float *P = rd(p, N * 4);
  snprintf(p, 512, "%s/%s_nrm.f32", d, g); float *Nn = rd(p, N * 3);
  /* 텍셀 하나의 실제 크기 (이웃과의 거리) */
  float *ts = calloc(N, 4);
  for (int y = 0; y < S; y++) for (int x = 0; x < S; x++) { size_t i = (size_t)y * S + x; if (P[i * 4 + 3] == 0) continue; float best = 1e9f;
    int dd[4][2] = {{1,0},{-1,0},{0,1},{0,-1}};
    for (int k = 0; k < 4; k++) { int xx = x + dd[k][0], yy = y + dd[k][1]; if (xx < 0 || yy < 0 || xx >= S || yy >= S) continue; size_t j = (size_t)yy * S + xx; if (P[j * 4 + 3] == 0) continue;
      float dx = P[i*4]-P[j*4], dy = P[i*4+1]-P[j*4+1], dz = P[i*4+2]-P[j*4+2]; float l = sqrtf(dx*dx+dy*dy+dz*dz); if (l > 1e-6f && l < best) best = l; }
    ts[i] = best < 1e8f ? best : 0.01f; }
  float *A = malloc(N * 12), *B = malloc(N * 12); memcpy(A, L, N * 12);
  const float h[5] = {1.f/16, 1.f/4, 3.f/8, 1.f/4, 1.f/16};
  for (int it = 0; it < IT; it++) {
    int st = 1 << it;
    float sl = 0.30f * K * (1.0f + 0.5f * it);   /* 밝기 차이 허용 (로그) */
    for (int y = 0; y < S; y++) for (int x = 0; x < S; x++) {
      size_t i = (size_t)y * S + x; if (P[i * 4 + 3] == 0) { B[i*3]=A[i*3]; B[i*3+1]=A[i*3+1]; B[i*3+2]=A[i*3+2]; continue; }
      float li = logf(0.0005f + 0.2126f*A[i*3] + 0.7152f*A[i*3+1] + 0.0722f*A[i*3+2]);
      float sp = ts[i] * st * 1.6f;   /* 이 단계에서 허용하는 3D 거리 */
      float acc[3] = {0,0,0}, wsum = 0;
      for (int dy = -2; dy <= 2; dy++) for (int dx = -2; dx <= 2; dx++) {
        int xx = x + dx * st, yy = y + dy * st; if (xx < 0 || yy < 0 || xx >= S || yy >= S) continue;
        size_t j = (size_t)yy * S + xx; if (P[j * 4 + 3] == 0) continue;
        float ex = P[i*4]-P[j*4], ey = P[i*4+1]-P[j*4+1], ez = P[i*4+2]-P[j*4+2];
        float dist2 = ex*ex+ey*ey+ez*ez;
        float wp = expf(-dist2 / (2 * sp * sp + 1e-12f));
        float nd = Nn[i*3]*Nn[j*3]+Nn[i*3+1]*Nn[j*3+1]+Nn[i*3+2]*Nn[j*3+2]; if (nd <= 0) continue;
        float wn = powf(nd, 64);
        float lj = logf(0.0005f + 0.2126f*A[j*3] + 0.7152f*A[j*3+1] + 0.0722f*A[j*3+2]);
        float wl = expf(-fabsf(li - lj) / sl);
        float w = h[dx+2] * h[dy+2] * wp * wn * wl;
        acc[0] += w*A[j*3]; acc[1] += w*A[j*3+1]; acc[2] += w*A[j*3+2]; wsum += w; }
      for (int k = 0; k < 3; k++) B[i*3+k] = acc[k] / wsum;
    }
    float *t = A; A = B; B = t;
  }
  /* 빈 칸은 원래 값(가장자리 번짐 채움) 유지 */
  for (size_t i = 0; i < N; i++) if (P[i * 4 + 3] == 0) for (int k = 0; k < 3; k++) A[i*3+k] = L[i*3+k];
  snprintf(p, 512, "%s/%s_dn.f32", d, g); FILE *f = fopen(p, "wb"); fwrite(A, 4, N * 3, f); fclose(f);
  printf("denoised %s %d\n", g, S); return 0;
}
