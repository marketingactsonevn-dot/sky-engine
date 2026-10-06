"""Additive geometry controls: final pixels/fields, isolated regions and existing recipes."""
from pathlib import Path
import sys, dataclasses
import cv2
import numpy as np
import pytest
ROOT=Path(__file__).resolve().parents[1]
for _p in (ROOT / 'bench/corpus', ROOT):
    sys.path.insert(0, str(_p))
from retouch import anatomy,core,protect,reshape,tuning,pipeline
from retouch.params import ReshapeParams,RetouchParams
import metrics
from test_eyeball_size_full_res import _land

@pytest.fixture(scope='module',params=['BCPP_03062026_L3_8.JPG','BCPP_09072026_L1_12.JPG'])
def ctx(request):
    path=ROOT.parent/'Demo/Ảnh Raw demo'/request.param
    assert path.exists()
    result=metrics.build_ctx(request.param,core.imread(str(path)),tuning.EngineTuning())
    assert result is not None
    return result

def final(ctx,p):
    h,w=ctx.bgr.shape[:2]
    mx,my,_=reshape._grouped_protected_displacement((h,w),ctx.face,p,ctx.t,ctx.mc)
    mx,my,meta=reshape.finalize_displacement(mx,my,ctx.face,p)
    assert protect.dem_topo(mx,my)==(0,0)
    assert not meta['blocked']
    return mx-np.arange(w,dtype=np.float32)[None],my-np.arange(h,dtype=np.float32)[:,None]

def moved(ctx,dx,dy,ids):
    pts=ctx.face.pts[list(ids)]
    return pts,_land(dx,dy,pts)

def test_eye_balance_improves_real_paired_shape_preserves_regions(ctx):
    dx,dy=final(ctx,ReshapeParams(eye_symmetry=100))
    f=ctx.face;ipd=float(f.ipd)
    ids=np.array(anatomy.EYE_RING_L);partners=anatomy.MIRROR[ids]
    _,left=moved(ctx,dx,dy,ids);_,right=moved(ctx,dx,dy,partners)
    def error(l,r):
        return np.linalg.norm(f.to_canonical(l)-f.to_canonical(r)*[-1,1],axis=1).mean()
    assert error(left,right)<error(f.pts[ids],f.pts[partners])*.99
    assert np.hypot(dx,dy).max()>.001*ipd
    for fixed in (anatomy.NOSE_SPINE,anatomy.LIP_UP_ARC,anatomy.BROW_LO_L,anatomy.BROW_LO_R):
        before,after=moved(ctx,dx,dy,fixed)
        assert np.linalg.norm(after-before,axis=1).max()<.004*ipd
    for iris in (anatomy.IRIS_RING_L,anatomy.IRIS_RING_R):
        before,after=moved(ctx,dx,dy,iris);delta=after-before
        assert np.linalg.norm(delta-delta.mean(0),axis=1).max()<.003*ipd
    # Deep background and held object cores stay still, independently of rendered appearance.
    inside=np.zeros(ctx.bgr.shape[:2],np.uint8)
    cv2.fillPoly(inside,[np.round(f.oval).astype(np.int32)],1)
    distance=cv2.distanceTransform(1-inside,cv2.DIST_L2,cv2.DIST_MASK_PRECISE)/ipd
    deep=(ctx.zone==metrics.ZONE_BG)&(distance>=protect.BG_FADE_IN)
    assert np.hypot(dx,dy)[deep].max()<.005*ipd

@pytest.mark.parametrize('side,value',[('l',100),('l',-100),('r',100),('r',-100)])
def test_brow_length_has_right_sign_and_no_eye_or_other_brow_edit(ctx,side,value):
    dx,dy=final(ctx,ReshapeParams(**{f'brow_length_{side}':value}))
    ipd=float(ctx.face.ipd)
    ring=anatomy.BROW_LO_L if side=='l' else anatomy.BROW_LO_R
    other=anatomy.BROW_LO_R if side=='l' else anatomy.BROW_LO_L
    before,after=moved(ctx,dx,dy,ring)
    change=np.linalg.norm(after[-1]-after[0])-np.linalg.norm(before[-1]-before[0])
    assert np.sign(value)*change>.005*ipd
    before,after=moved(ctx,dx,dy,other)
    assert np.linalg.norm(after-before,axis=1).max()<.002*ipd
    for eye in (anatomy.EYE_RING_L,anatomy.EYE_RING_R):
        before,after=moved(ctx,dx,dy,eye)
        assert np.linalg.norm(after-before,axis=1).max()<.0005*ipd


def test_zero_defaults_legacy_recipe_and_preview_export_agreement(ctx,monkeypatch):
    bgr=core.to_float(ctx.bgr)
    assert reshape.is_identity(ReshapeParams())
    legacy=RetouchParams(reshape=ReshapeParams(jaw_l=20,eye_size_r=15),pipeline_version=5)
    actual=pipeline.apply(bgr,legacy,ctx.t,quality='exact',faces=[ctx.face],reshape_caches=[ctx.mc])
    # Old operation graph with new registrations removed must produce exactly the same pixels.
    with monkeypatch.context() as m:
        for k in ('eye_symmetry','brow_length_l','brow_length_r'):m.delitem(anatomy.SPEC,k)
        reshape._GROUP_GRID_MEMO.clear();reshape._GROUP_ONE_MEMO.clear();reshape._DISP_MEMO.clear()
        old=pipeline.apply(bgr,legacy,ctx.t,quality='exact',faces=[ctx.face],reshape_caches=[ctx.mc])
    assert np.array_equal(actual,old)
    p=dataclasses.replace(legacy,reshape=ReshapeParams(eye_symmetry=70,brow_length_l=55))
    fast=pipeline.apply(bgr,p,ctx.t,quality='fast',faces=[ctx.face],reshape_caches=[ctx.mc])
    exact=pipeline.apply(bgr,p,ctx.t,quality='exact',faces=[ctx.face],reshape_caches=[ctx.mc])
    assert np.array_equal(fast,exact)
    assert not np.array_equal(exact,bgr)
    final(ctx,p.reshape)


def test_pose_attenuation_and_negative_symmetry_are_explicit(ctx):
    f=ctx.face;p=ReshapeParams(eye_symmetry=100)
    frontal=dataclasses.replace(f,yaw=0.)
    turned=dataclasses.replace(f,yaw=np.deg2rad(30))
    a=reshape._eye_symmetry_curve_delta(frontal,p,tuple(anatomy.EYE_RING_L))
    b=reshape._eye_symmetry_curve_delta(turned,p,tuple(anatomy.EYE_RING_L))
    np.testing.assert_allclose(b,a*.15,atol=1e-8)
    assert np.array_equal(reshape._eye_symmetry_curve_delta(f,ReshapeParams(eye_symmetry=-100),tuple(anatomy.EYE_RING_L)),np.zeros_like(a))


def test_two_real_faces_have_separate_geometry_cache_and_shared_preview_export():
    from retouch import landmarks,masks
    path=ROOT/'bench/corpus/images/ffhq/41004.png'
    assert path.exists()
    bgr=core.to_float(core.imread(str(path)));t=tuning.EngineTuning()
    faces=landmarks.detect(bgr,int(t.oval_points));assert len(faces)>=2
    caches=[masks.MaskCache(bgr,f,t) for f in faces]
    params=RetouchParams(reshape=ReshapeParams(eye_symmetry=80,brow_length_l=60),pipeline_version=5)
    exact=pipeline.apply(bgr,params,t,quality='exact',faces=faces,reshape_caches=caches)
    fast=pipeline.apply(bgr,params,t,quality='fast',faces=faces,reshape_caches=caches)
    assert np.array_equal(exact,fast)
    assert not np.array_equal(exact,bgr)
    # Same sliders on distinct faces cannot alias cached anatomy; returning to the first
    # face must retain its exact output. This does not imply a per-face value selector.
    one=reshape.warp(bgr,faces[0],params.reshape,t,caches[0])
    two=reshape.warp(bgr,faces[1],params.reshape,t,caches[1])
    again=reshape.warp(bgr,faces[0],params.reshape,t,caches[0])
    assert np.array_equal(one,again)
    assert not np.array_equal(one,two)


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
