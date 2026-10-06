"""Recipe v5 Face Size: compact support without sacrificing contour delivery or legacy pixels.

Real measured failing cases: v4 moves far background 7.86–9.06% IPD (target2%).
Two existing non-holdout studio fixtures cover weakest median and lower-quartile contour.
Run through the repository heavy-work lock; uses installed segmentation models.
"""
from pathlib import Path
import sys
import dataclasses
import cv2
import numpy as np
import pytest
ROOT=Path(__file__).resolve().parents[1]
for _p in (ROOT / 'bench/corpus', ROOT):
    sys.path.insert(0, str(_p))
from retouch import anatomy,core,protect,reshape,tuning,pipeline,masks,landmarks
from retouch.params import ReshapeParams,RetouchParams
import metrics
from test_face_size_keep_pullback import _sample

@pytest.fixture(scope='module', params=['BCPP_03062026_L3_8.JPG','BCPP_09072026_L1_12.JPG'])
def ctx(request):
    path=ROOT.parent/'Demo/Ảnh Raw demo'/request.param
    assert path.exists(), f'Missing required qualification fixture: {path}'
    result=metrics.build_ctx(request.param,core.imread(str(path)),tuning.EngineTuning())
    assert result is not None
    return result

@pytest.mark.parametrize('val',[-100,100])
def test_support_contour_topology_and_background(ctx,val):
    h,w=ctx.bgr.shape[:2];f=ctx.face;p=ReshapeParams(face_size=val)
    ix=np.arange(w,dtype=np.float32)[None,:];iy=np.arange(h,dtype=np.float32)[:,None]
    # Independent exact-distance selector also catches a bound relying on chamfer rounding.
    inside=np.zeros((h,w),np.uint8);cv2.fillPoly(inside,[np.round(f.oval).astype(np.int32)],1)
    exact=cv2.distanceTransform(1-inside,cv2.DIST_L2,cv2.DIST_MASK_PRECISE)/float(f.ipd)
    a=val/100*anatomy.SPEC['face_size'].max_disp;c=f.pts[reshape.FACE_SCALE_PIVOT].astype(np.float64).mean(0)
    S=np.asarray(f.oval,np.float64);Y=c+(1+a)*(S-c);wanted=np.maximum(np.linalg.norm(-a*(S-c),axis=1),1e-9)
    results=[]
    for local in [False,True]:
        mx,my,_=reshape._grouped_protected_displacement((h,w),f,p,ctx.t,ctx.mc,face_size_local=local)
        mx,my,meta=reshape.finalize_displacement(mx,my,f,p)
        dx,dy=mx-ix,my-iy;mag=np.hypot(dx,dy)
        ratio=np.hypot(_sample(dx,Y),_sample(dy,Y))/wanted
        bg=(ctx.zone==metrics.ZONE_BG)&(exact>=protect.BG_FADE_IN)
        assert bg.any()
        peak=float(mag[bg].max()/f.ipd*100)
        results.append((peak,ratio))
        if local:
            assert peak<=2.0, f'{ctx.id} {val}: background {peak}% IPD'
            assert protect.dem_topo(mx,my)==(0,0)
            assert meta['reshape_clamp_factor']==1.0
            assert np.median(ratio)>=.95
            if '09072026' in ctx.id and val>0: assert np.percentile(ratio,25)>=.62
    assert results[0][0]>2.0, 'Old behavior must fail the existing design target'
    assert np.max(np.abs(results[1][1]-results[0][1]))<.002, 'Support must preserve contour delivery'


def test_warp_version_cache_isolation_and_zero_identity(ctx):
    bgr=core.to_float(ctx.bgr);p=ReshapeParams(face_size=100)
    old=reshape.warp(bgr,ctx.face,p,ctx.t,ctx.mc)
    new=reshape.warp(bgr,ctx.face,p,ctx.t,ctx.mc,face_size_local=True)
    again=reshape.warp(bgr,ctx.face,p,ctx.t,ctx.mc)
    assert np.array_equal(old,again), 'v5 cannot pollute legacy warp cache'
    assert np.max(np.abs(new-old))>.001, 'Positive control: this is a real pixel change'
    other=ReshapeParams(jaw_l=20,jaw_r=20)
    assert np.array_equal(reshape.warp(bgr,ctx.face,other,ctx.t,ctx.mc),
                          reshape.warp(bgr,ctx.face,other,ctx.t,ctx.mc,face_size_local=True))
    # Full pipeline/export and fast-preview must select the same versioned route.
    legacy_result=None
    for version in [1,2,3,4,5]:
        params=RetouchParams(reshape=p,pipeline_version=version)
        actual=pipeline.apply(bgr,params,ctx.t,quality='exact',faces=[ctx.face],reshape_caches=[ctx.mc])
        if version==1: legacy_result=actual
        if version<5: assert np.array_equal(actual,legacy_result)
        else: assert np.max(np.abs(actual-legacy_result))>.001
        fast=pipeline.apply(bgr,params,ctx.t,quality='fast',faces=[ctx.face],reshape_caches=[ctx.mc])
        assert np.array_equal(fast,actual)


def test_v5_composed_eye_keeps_lid_and_field_alive(ctx):
    from test_eyeball_size_full_res import LID_CEIL_IPD, CENTRE_CEIL_IPD, _land, _raw
    f=ctx.face;h,w=ctx.bgr.shape[:2];shape=(h,w);ipd=float(f.ipd)
    lid=f.pts[list(anatomy.EYE_RING_L)].astype(np.float64)
    centre=f.pts[list(anatomy.IRIS_RING_L)].astype(np.float64).mean(0,keepdims=True)
    ix=np.arange(w,dtype=np.float32)[None,:];iy=np.arange(h,dtype=np.float32)[:,None]
    for val in [-100,100]:
        base=ReshapeParams(face_size=val,eye_size_l=30,eye_size_r=30)
        mx,my,_=reshape._grouped_protected_displacement(shape,f,base,ctx.t,ctx.mc,face_size_local=True)
        ax,ay,_=reshape.finalize_displacement(mx,my,f,base)
        for ev in [-100,100]:
            p=dataclasses.replace(base,eyeball_size_l=ev)
            mx,my,_=reshape._grouped_protected_displacement(shape,f,p,ctx.t,ctx.mc,face_size_local=True)
            bx,by,_=reshape.finalize_displacement(mx,my,f,p)
            assert protect.dem_topo(bx,by)==(0,0)
            assert np.hypot(*(_land(bx-ix,by-iy,lid)-_land(ax-ix,ay-iy,lid)).T).max()/ipd<=LID_CEIL_IPD
            assert np.hypot(*(_land(bx-ix,by-iy,centre)-_land(ax-ix,ay-iy,centre)).T).max()/ipd<=CENTRE_CEIL_IPD
            ex,ey=_raw(shape,f,'eyeball_size_l',ev)
            assert np.hypot(bx-ax,by-ay).max()/np.hypot(ex,ey).max()>=.95


def test_two_faces_v5_export_preview_and_legacy():
    path=ROOT/'bench/corpus/images/ffhq/41004.png'
    assert path.exists(), f'Missing required two-face fixture: {path}'
    bgr=core.to_float(core.imread(str(path)));t=tuning.EngineTuning()
    faces=landmarks.detect(bgr,int(t.oval_points));assert len(faces)>=2
    caches=[masks.MaskCache(bgr,f,t) for f in faces]
    params=RetouchParams(reshape=ReshapeParams(face_size=-100),pipeline_version=4)
    old=pipeline.apply(bgr,params,t,quality='exact',faces=faces,reshape_caches=caches)
    newer=dataclasses.replace(params,pipeline_version=5)
    new=pipeline.apply(bgr,newer,t,quality='exact',faces=faces,reshape_caches=caches)
    fast=pipeline.apply(bgr,newer,t,quality='fast',faces=faces,reshape_caches=caches)
    again=pipeline.apply(bgr,params,t,quality='exact',faces=faces,reshape_caches=caches)
    assert np.array_equal(new,fast)
    assert np.array_equal(old,again)
    assert np.max(np.abs(new-old))>.001


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
