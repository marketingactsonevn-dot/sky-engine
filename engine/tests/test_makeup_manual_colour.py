"""Manual source-colour attenuation/reference sampling is NOT automatic makeup removal."""
import sys
from pathlib import Path
import cv2
import numpy as np
import pytest
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'engine'))
sys.path.insert(0,str(Path(__file__).parent))
from retouch import makeup,masks,pipeline,core
from retouch.params import RetouchParams
from test_makeup_eye import _fx,_T,MO


def render(src,faces,mk):
    return pipeline.apply(src,RetouchParams.from_dict({'makeup':mk}),_T,faces=list(faces))


def test_reduction_defaults_old_recipe_and_disabled_are_identical():
    src,faces,_=_fx(MO[0]);base=render(src,faces,{})
    assert np.array_equal(base,render(src,faces,{'lips':{'reduce_colour':0},'blush':{'reduce_l':0},'eyeshadow':{'reduce_r':0}}))
    assert np.array_equal(base,render(src,faces,{'enabled':False,'lips':{'reduce_colour':100}}))
    assert not makeup.touched(RetouchParams.from_dict({'makeup':{}}).makeup)
    assert makeup.touched(RetouchParams.from_dict({'makeup':{'lips':{'reduce_colour':20}}}).makeup)


@pytest.mark.parametrize('group,key,index',[('lips','reduce_colour',0),('blush','reduce_l',1),('eyeshadow','reduce_l',3)])
def test_region_changes_live_pixels_but_preserves_luminance_and_outside(group,key,index):
    src,faces,mc=_fx(MO[0]);base=src
    p=RetouchParams.from_dict({'makeup':{group:{key:100}}})
    out=makeup.apply(src,faces[0],p.makeup,_T,mc)
    # Pipeline crops the face before segmentation, so its mask is deliberately not the
    # separately segmented full-frame mask. Check activation there; exact support here.
    assert np.max(np.abs(render(src,faces,{group:{key:100}})-render(src,faces,{})))>.001
    d=np.abs(out-base).max(axis=2)
    mask=makeup._reduction_mask(mc,_T,index)
    assert d.max()>.001, (group,float(d.max()))
    assert d[mask<=1e-5].max()==0
    lab0,lab1=core.to_lab(base),core.to_lab(out)
    active=d>1e-5
    assert np.percentile(np.abs(lab1[...,0]-lab0[...,0])[active],99)<.15
    assert np.max(np.linalg.norm(lab1[...,1:]-lab0[...,1:],axis=2))<6.2
    # Face shape and pores/shading are not replaced with a generated image.
    assert np.corrcoef(lab0[...,0][active],lab1[...,0][active])[0,1]>.999


def test_reduction_is_monotone_and_per_face():
    src,faces,_=_fx(MO[0]);base=render(src,faces,{})
    low=render(src,faces,{'lips':{'reduce_colour':30}})
    high=render(src,faces,{'lips':{'reduce_colour':100}})
    assert np.abs(high-base).mean()>np.abs(low-base).mean()>0
    p=RetouchParams.from_dict({'makeup':{'faces':[{'index':1,'lips':{'reduce_colour':100}}]}})
    assert makeup.apply(src,faces[0],p.makeup,_T,masks.MaskCache(src,faces[0],_T),index=0) is src
    out=makeup.apply(src,faces[0],p.makeup,_T,masks.MaskCache(src,faces[0],_T),index=1)
    assert np.abs(out-src).max()>.001


def test_explicit_reference_sampling_does_not_return_inferred_makeup_parameters(tmp_path):
    path=str(ROOT/'Demo'/'Ảnh Raw demo'/MO[0])
    for region in ('lips','cheeks','eyeshadow'):
        result=makeup.reference_colour_file(path,region)
        assert len(result['colors'])==1,region
        colour=result['colors'][0]
        assert all(0<=v<=1 for v in colour['bgr'])
        rgb=np.rint(np.array(colour['bgr'])[::-1]*255).astype(int)
        assert colour['hex']=='#%02X%02X%02X'%tuple(rgb)
        assert 'values' not in result and 'confidence' not in result
        assert 'not automatic makeup transfer' in result['note']
    blank=tmp_path/'blank.png';cv2.imwrite(str(blank),np.full((200,200,3),127,np.uint8))
    assert makeup.reference_colour_file(str(blank),'lips')['colors']==[]
    with pytest.raises(ValueError):makeup.reference_colour_file(path,'unknown')
    with pytest.raises(FileNotFoundError):makeup.reference_colour_file(str(tmp_path/'absent.png'),'lips')


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-q"]))
