fn rd(i:i32,o:i32,n:i32,m:&[i32])->i32{assert!(i>=0&&i<n);m[(o+i)as usize]}
fn wr(i:i32,o:i32,n:i32,v:i32,m:&mut[i32]){assert!(i>=0&&i<n);m[(o+i)as usize]=v;}
fn c_abs(va:i32,m:&mut[i32])->i32{
 if (((va<0)as i32))!=0{
  return -(va);
 }
 return va;
 0;
}
fn c_sign(va:i32,m:&mut[i32])->i32{
 if (((va>0)as i32))!=0{
  return 1;
 }
 if (((va<0)as i32))!=0{
  return -(1);
 }
 return 0;
 0;
}
fn c_valid(va:i32,m:&mut[i32])->i32{
 return ((((((va>=0)as i32))!=0)&&((((va<64)as i32))!=0))as i32);
 0;
}
fn c_square(va:i32,m:&mut[i32])->i32{
 if (((c_valid(va,m)==0)as i32))!=0{
  return 0;
 }
 return rd(va,0,64,m);
 0;
}
fn c_turn(m:&mut[i32])->i32{
 return rd(0,64,9,m);
 0;
}
fn c_info(va:i32,m:&mut[i32])->i32{
 if (((((((va>=0)as i32))!=0)&&((((va<9)as i32))!=0))as i32))!=0{
  return rd(va,64,9,m);
 }
 return 0;
 0;
}
fn c_clear_position(va:i32,m:&mut[i32])->i32{
 let mut vb:i32=0;
 for _ in 0..(64){
  wr(vb,0,64,0,m);
  vb=(vb+1);
 }
 vb=0;
 for _ in 0..(9){
  wr(vb,64,9,0,m);
  vb=(vb+1);
 }
 wr(0,64,9,va,m);
 wr(5,64,9,-(1),m);
 wr(7,64,9,1,m);
 return 1;
 0;
}
fn c_set_square(va:i32,vb:i32,m:&mut[i32])->i32{
 if (((((((c_valid(va,m)==0)as i32))!=0)||((((c_abs(vb,m)>6)as i32))!=0))as i32))!=0{
  return 0;
 }
 wr(va,0,64,vb,m);
 return 1;
 0;
}
fn c_set_info(va:i32,vb:i32,m:&mut[i32])->i32{
 if (((((((va<0)as i32))!=0)||((((va>=9)as i32))!=0))as i32))!=0{
  return 0;
 }
 wr(va,64,9,vb,m);
 return 1;
 0;
}
fn c_reset(m:&mut[i32])->i32{
 c_clear_position(1,m);
 wr(0,0,64,4,m);
 wr(1,0,64,2,m);
 wr(2,0,64,3,m);
 wr(3,0,64,5,m);
 wr(4,0,64,6,m);
 wr(5,0,64,3,m);
 wr(6,0,64,2,m);
 wr(7,0,64,4,m);
 wr(56,0,64,-(4),m);
 wr(57,0,64,-(2),m);
 wr(58,0,64,-(3),m);
 wr(59,0,64,-(5),m);
 wr(60,0,64,-(6),m);
 wr(61,0,64,-(3),m);
 wr(62,0,64,-(2),m);
 wr(63,0,64,-(4),m);
 let mut va:i32=0;
 for _ in 0..(8){
  wr((8+va),0,64,1,m);
  wr((48+va),0,64,-(1),m);
  va=(va+1);
 }
 wr(1,64,9,1,m);
 wr(2,64,9,1,m);
 wr(3,64,9,1,m);
 wr(4,64,9,1,m);
 c_remember(m);
 return 1;
 0;
}
fn c_clear_path(va:i32,vb:i32,m:&mut[i32])->i32{
 let mut vc:i32=((vb%8)-(va%8));
 let mut vd:i32=((vb/8)-(va/8));
 let mut ve:i32=(c_sign(vc,m)+(8*c_sign(vd,m)));
 let mut vf:i32=(va+ve);
 if (((ve==0)as i32))!=0{
  return 0;
 }
 while (((vf!=vb)as i32))!=0{
  if (((((((c_valid(vf,m)==0)as i32))!=0)||((((rd(vf,0,64,m)!=0)as i32))!=0))as i32))!=0{
   return 0;
  }
  vf=(vf+ve);
 }
 return 1;
 0;
}
fn c_attack(va:i32,vb:i32,m:&mut[i32])->i32{
 if (((((((((((c_valid(va,m)==0)as i32))!=0)||((((c_valid(vb,m)==0)as i32))!=0))as i32))!=0)||((((va==vb)as i32))!=0))as i32))!=0{
  return 0;
 }
 let mut vc:i32=rd(va,0,64,m);
 let mut vd:i32=c_abs(vc,m);
 let mut ve:i32=((vb%8)-(va%8));
 let mut vf:i32=((vb/8)-(va/8));
 let mut vg:i32=c_abs(ve,m);
 let mut vh:i32=c_abs(vf,m);
 if (((vd==0)as i32))!=0{
  return 0;
 }
 if (((vd==1)as i32))!=0{
  return ((((((vg==1)as i32))!=0)&&((((vf==c_sign(vc,m))as i32))!=0))as i32);
 }
 if (((vd==2)as i32))!=0{
  return ((((((((((vg==2)as i32))!=0)&&((((vh==1)as i32))!=0))as i32))!=0)||((((((((vg==1)as i32))!=0)&&((((vh==2)as i32))!=0))as i32))!=0))as i32);
 }
 if (((vd==6)as i32))!=0{
  return ((((((vg<=1)as i32))!=0)&&((((vh<=1)as i32))!=0))as i32);
 }
 if (((((((vd==3)as i32))!=0)&&((((vg==vh)as i32))!=0))as i32))!=0{
  return c_clear_path(va,vb,m);
 }
 if (((((((vd==4)as i32))!=0)&&((((((((vg==0)as i32))!=0)||((((vh==0)as i32))!=0))as i32))!=0))as i32))!=0{
  return c_clear_path(va,vb,m);
 }
 if (((((((vd==5)as i32))!=0)&&((((((((((((vg==vh)as i32))!=0)||((((vg==0)as i32))!=0))as i32))!=0)||((((vh==0)as i32))!=0))as i32))!=0))as i32))!=0{
  return c_clear_path(va,vb,m);
 }
 return 0;
 0;
}
fn c_attacked(va:i32,vb:i32,m:&mut[i32])->i32{
 let mut vc:i32=0;
 while (((vc<64)as i32))!=0{
  if (((((((c_sign(rd(vc,0,64,m),m)==vb)as i32))!=0)&&((c_attack(vc,va,m))!=0))as i32))!=0{
   return 1;
  }
  vc=(vc+1);
 }
 return 0;
 0;
}
fn c_king(va:i32,m:&mut[i32])->i32{
 let mut vb:i32=0;
 while (((vb<64)as i32))!=0{
  if (((rd(vb,0,64,m)==(6*va))as i32))!=0{
   return vb;
  }
  vb=(vb+1);
 }
 return -(1);
 0;
}
fn c_check(va:i32,m:&mut[i32])->i32{
 let mut vb:i32=c_king(va,m);
 if (((vb<0)as i32))!=0{
  return 1;
 }
 return c_attacked(vb,-(va),m);
 0;
}
fn c_castle(va:i32,vb:i32,vc:i32,m:&mut[i32])->i32{
 let mut vd:i32=0;
 let mut ve:i32=1;
 if (((vc<0)as i32))!=0{
  vd=56;
  ve=3;
 }
 if (((((((((((va!=(vd+4))as i32))!=0)||((((rd(va,0,64,m)!=(6*vc))as i32))!=0))as i32))!=0)||((c_attacked(va,-(vc),m))!=0))as i32))!=0{
  return 0;
 }
 if (((vb==(vd+6))as i32))!=0{
  if (((((((((((((((rd(ve,64,9,m)==0)as i32))!=0)||((((rd((vd+7),0,64,m)!=(4*vc))as i32))!=0))as i32))!=0)||((((rd((vd+5),0,64,m)!=0)as i32))!=0))as i32))!=0)||((((rd((vd+6),0,64,m)!=0)as i32))!=0))as i32))!=0{
   return 0;
  }
  return ((((((c_attacked((vd+5),-(vc),m)==0)as i32))!=0)&&((((c_attacked((vd+6),-(vc),m)==0)as i32))!=0))as i32);
 }
 if (((vb==(vd+2))as i32))!=0{
  if (((((((((((((((((((rd((ve+1),64,9,m)==0)as i32))!=0)||((((rd(vd,0,64,m)!=(4*vc))as i32))!=0))as i32))!=0)||((((rd((vd+1),0,64,m)!=0)as i32))!=0))as i32))!=0)||((((rd((vd+2),0,64,m)!=0)as i32))!=0))as i32))!=0)||((((rd((vd+3),0,64,m)!=0)as i32))!=0))as i32))!=0{
   return 0;
  }
  return ((((((c_attacked((vd+3),-(vc),m)==0)as i32))!=0)&&((((c_attacked((vd+2),-(vc),m)==0)as i32))!=0))as i32);
 }
 return 0;
 0;
}
fn c_pseudo(va:i32,vb:i32,vc:i32,m:&mut[i32])->i32{
 if (((((((((((c_valid(va,m)==0)as i32))!=0)||((((c_valid(vb,m)==0)as i32))!=0))as i32))!=0)||((((va==vb)as i32))!=0))as i32))!=0{
  return 0;
 }
 let mut vd:i32=rd(va,0,64,m);
 let mut ve:i32=rd(vb,0,64,m);
 let mut vf:i32=rd(0,64,9,m);
 let mut vg:i32=c_abs(vd,m);
 let mut vh:i32=((vb%8)-(va%8));
 let mut vi:i32=((vb/8)-(va/8));
 let mut vj:i32=c_abs(vh,m);
 if (((((((((((((((vd==0)as i32))!=0)||((((c_sign(vd,m)!=vf)as i32))!=0))as i32))!=0)||((((c_sign(ve,m)==vf)as i32))!=0))as i32))!=0)||((((c_abs(ve,m)==6)as i32))!=0))as i32))!=0{
  return 0;
 }
 if (((vg==1)as i32))!=0{
  if ((((((((vb/8)==0)as i32))!=0)||(((((vb/8)==7)as i32))!=0))as i32))!=0{
   if (((((((vc<2)as i32))!=0)||((((vc>5)as i32))!=0))as i32))!=0{
    return 0;
   }
  }
  if (((((((vh==0)as i32))!=0)&&((((ve==0)as i32))!=0))as i32))!=0{
   if (((vi==vf)as i32))!=0{
    return 1;
   }
   if (((((((((((vi==(2*vf))as i32))!=0)&&((((((((((((vf==1)as i32))!=0)&&(((((va/8)==1)as i32))!=0))as i32))!=0)||((((((((vf==-(1))as i32))!=0)&&(((((va/8)==6)as i32))!=0))as i32))!=0))as i32))!=0))as i32))!=0)&&((((rd((va+(8*vf)),0,64,m)==0)as i32))!=0))as i32))!=0{
    return 1;
   }
   return 0;
  }
  if (((((((vj==1)as i32))!=0)&&((((vi==vf)as i32))!=0))as i32))!=0{
   if (((((((ve!=0)as i32))!=0)&&((((c_sign(ve,m)==-(vf))as i32))!=0))as i32))!=0{
    return 1;
   }
   if (((((((((((ve==0)as i32))!=0)&&((((vb==rd(5,64,9,m))as i32))!=0))as i32))!=0)&&((((rd((vb-(8*vf)),0,64,m)==-(vf))as i32))!=0))as i32))!=0{
    return 1;
   }
  }
  return 0;
 }
 if (((((((((((vg==6)as i32))!=0)&&((((vj==2)as i32))!=0))as i32))!=0)&&((((vi==0)as i32))!=0))as i32))!=0{
  return c_castle(va,vb,vf,m);
 }
 return c_attack(va,vb,m);
 0;
}
fn c_legal(va:i32,vb:i32,vc:i32,m:&mut[i32])->i32{
 if (((c_pseudo(va,vb,vc,m)==0)as i32))!=0{
  return 0;
 }
 let mut vd:i32=rd(va,0,64,m);
 let mut ve:i32=rd(vb,0,64,m);
 let mut vf:i32=rd(0,64,9,m);
 let mut vg:i32=-(1);
 let mut vh:i32=0;
 let mut vi:i32=-(1);
 let mut vj:i32=-(1);
 let mut vk:i32=0;
 let mut vl:i32=0;
 let mut vm:i32=0;
 if (((((((((((c_abs(vd,m)==1)as i32))!=0)&&((((ve==0)as i32))!=0))as i32))!=0)&&(((((va%8)!=(vb%8))as i32))!=0))as i32))!=0{
  vg=(vb-(8*vf));
  vh=rd(vg,0,64,m);
  wr(vg,0,64,0,m);
 }
 if (((((((c_abs(vd,m)==6)as i32))!=0)&&((((c_abs((vb-va),m)==2)as i32))!=0))as i32))!=0{
  if (((vb>va)as i32))!=0{
   vi=(va+3);
   vj=(va+1);
  }
  else{
   vi=(va-4);
   vj=(va-1);
  }
  vk=rd(vi,0,64,m);
  vl=rd(vj,0,64,m);
  wr(vi,0,64,0,m);
  wr(vj,0,64,vk,m);
 }
 wr(va,0,64,0,m);
 wr(vb,0,64,vd,m);
 if (((((((c_abs(vd,m)==1)as i32))!=0)&&(((((((((vb/8)==0)as i32))!=0)||(((((vb/8)==7)as i32))!=0))as i32))!=0))as i32))!=0{
  wr(vb,0,64,(vc*vf),m);
 }
 vm=((c_check(vf,m)==0)as i32);
 wr(va,0,64,vd,m);
 wr(vb,0,64,ve,m);
 if (((vg>=0)as i32))!=0{
  wr(vg,0,64,vh,m);
 }
 if (((vi>=0)as i32))!=0{
  wr(vi,0,64,vk,m);
  wr(vj,0,64,vl,m);
 }
 return vm;
 0;
}
fn c_play(va:i32,vb:i32,vc:i32,m:&mut[i32])->i32{
 if (((c_legal(va,vb,vc,m)==0)as i32))!=0{
  return 0;
 }
 let mut vd:i32=rd(va,0,64,m);
 let mut ve:i32=rd(vb,0,64,m);
 let mut vf:i32=rd(0,64,9,m);
 let mut vg:i32=0;
 let mut vh:i32=0;
 let mut vi:i32=0;
 if (((((((((((c_abs(vd,m)==1)as i32))!=0)&&((((ve==0)as i32))!=0))as i32))!=0)&&(((((va%8)!=(vb%8))as i32))!=0))as i32))!=0{
  vi=(vb-(8*vf));
  ve=rd(vi,0,64,m);
  wr(vi,0,64,0,m);
 }
 if (((c_abs(vd,m)==6)as i32))!=0{
  if (((vf==1)as i32))!=0{
   wr(1,64,9,0,m);
   wr(2,64,9,0,m);
  }
  else{
   wr(3,64,9,0,m);
   wr(4,64,9,0,m);
  }
  if (((c_abs((vb-va),m)==2)as i32))!=0{
   if (((vb>va)as i32))!=0{
    vg=(va+3);
    vh=(va+1);
   }
   else{
    vg=(va-4);
    vh=(va-1);
   }
   wr(vh,0,64,rd(vg,0,64,m),m);
   wr(vg,0,64,0,m);
  }
 }
 if (((((((va==0)as i32))!=0)||((((vb==0)as i32))!=0))as i32))!=0{
  wr(2,64,9,0,m);
 }
 if (((((((va==7)as i32))!=0)||((((vb==7)as i32))!=0))as i32))!=0{
  wr(1,64,9,0,m);
 }
 if (((((((va==56)as i32))!=0)||((((vb==56)as i32))!=0))as i32))!=0{
  wr(4,64,9,0,m);
 }
 if (((((((va==63)as i32))!=0)||((((vb==63)as i32))!=0))as i32))!=0{
  wr(3,64,9,0,m);
 }
 wr(va,0,64,0,m);
 wr(vb,0,64,vd,m);
 if (((((((c_abs(vd,m)==1)as i32))!=0)&&(((((((((vb/8)==0)as i32))!=0)||(((((vb/8)==7)as i32))!=0))as i32))!=0))as i32))!=0{
  wr(vb,0,64,(vc*vf),m);
 }
 wr(5,64,9,-(1),m);
 if (((((((c_abs(vd,m)==1)as i32))!=0)&&((((c_abs((vb-va),m)==16)as i32))!=0))as i32))!=0{
  wr(5,64,9,((va+vb)/2),m);
 }
 if (((((((c_abs(vd,m)==1)as i32))!=0)||((((ve!=0)as i32))!=0))as i32))!=0{
  wr(6,64,9,0,m);
 }
 else{
  wr(6,64,9,(rd(6,64,9,m)+1),m);
 }
 if (((vf==-(1))as i32))!=0{
  wr(7,64,9,(rd(7,64,9,m)+1),m);
 }
 wr(0,64,9,-(vf),m);
 if (((((((c_abs(vd,m)==1)as i32))!=0)||((((ve!=0)as i32))!=0))as i32))!=0{
  wr(8,64,9,0,m);
 }
 c_remember(m);
 return 1;
 0;
}
fn c_piece_has_move(va:i32,m:&mut[i32])->i32{
 let mut vb:i32=c_abs(rd(va,0,64,m),m);
 let mut vc:i32=rd(0,64,9,m);
 let mut vd:i32=(va%8);
 let mut ve:i32=(va/8);
 let mut vf:i32=-(1);
 let mut vg:i32=-(1);
 let mut vh:i32=0;
 let mut vi:i32=0;
 let mut vj:i32=0;
 let mut vk:i32=0;
 let mut vl:i32=0;
 if (((vb==1)as i32))!=0{
  if (((((c_legal(va,(va+(8*vc)),5,m))!=0)||((c_legal(va,(va+(16*vc)),5,m))!=0))as i32))!=0{
   return 1;
  }
  if (((((((vd>0)as i32))!=0)&&((c_legal(va,((va+(8*vc))-1),5,m))!=0))as i32))!=0{
   return 1;
  }
  if (((((((vd<7)as i32))!=0)&&((c_legal(va,((va+(8*vc))+1),5,m))!=0))as i32))!=0{
   return 1;
  }
  return 0;
 }
 if (((vb==2)as i32))!=0{
  vf=-(2);
  while (((vf<=2)as i32))!=0{
   vg=-(2);
   while (((vg<=2)as i32))!=0{
    if ((((c_abs(vf,m)*c_abs(vg,m))==2)as i32))!=0{
     vh=(vd+vf);
     vi=(ve+vg);
     if (((((((((((((((((((vh>=0)as i32))!=0)&&((((vh<8)as i32))!=0))as i32))!=0)&&((((vi>=0)as i32))!=0))as i32))!=0)&&((((vi<8)as i32))!=0))as i32))!=0)&&((c_legal(va,((vi*8)+vh),5,m))!=0))as i32))!=0{
      return 1;
     }
    }
    vg=(vg+1);
   }
   vf=(vf+1);
  }
  return 0;
 }
 if (((((((vb==6)as i32))!=0)&&((((((c_legal(va,(va+2),5,m))!=0)||((c_legal(va,(va-2),5,m))!=0))as i32))!=0))as i32))!=0{
  return 1;
 }
 while (((vf<=1)as i32))!=0{
  vg=-(1);
  while (((vg<=1)as i32))!=0{
   if (((((((((((vf!=0)as i32))!=0)||((((vg!=0)as i32))!=0))as i32))!=0)&&((((((((((((((((vb==5)as i32))!=0)||((((vb==6)as i32))!=0))as i32))!=0)||((((((((((((vb==3)as i32))!=0)&&((((c_abs(vf,m)==1)as i32))!=0))as i32))!=0)&&((((c_abs(vg,m)==1)as i32))!=0))as i32))!=0))as i32))!=0)||((((((((vb==4)as i32))!=0)&&((((((((vf==0)as i32))!=0)||((((vg==0)as i32))!=0))as i32))!=0))as i32))!=0))as i32))!=0))as i32))!=0{
    vk=1;
    vl=0;
    while (((((((vk<=7)as i32))!=0)&&((((vl==0)as i32))!=0))as i32))!=0{
     vh=(vd+(vf*vk));
     vi=(ve+(vg*vk));
     if (((((((((((((((vh<0)as i32))!=0)||((((vh>=8)as i32))!=0))as i32))!=0)||((((vi<0)as i32))!=0))as i32))!=0)||((((vi>=8)as i32))!=0))as i32))!=0{
      vl=1;
     }
     else{
      vj=((vi*8)+vh);
      if (c_legal(va,vj,5,m))!=0{
       return 1;
      }
      if (((((((rd(vj,0,64,m)!=0)as i32))!=0)||((((vb==6)as i32))!=0))as i32))!=0{
       vl=1;
      }
     }
     vk=(vk+1);
    }
   }
   vg=(vg+1);
  }
  vf=(vf+1);
 }
 return 0;
 0;
}
fn c_has_moves(m:&mut[i32])->i32{
 let mut va:i32=0;
 while (((va<64)as i32))!=0{
  if (((((((c_sign(rd(va,0,64,m),m)==rd(0,64,9,m))as i32))!=0)&&((c_piece_has_move(va,m))!=0))as i32))!=0{
   return 1;
  }
  va=(va+1);
 }
 return 0;
 0;
}
fn c_position_key(m:&mut[i32])->i32{
 let mut va:i32=0;
 let mut vb:i32=0;
 let mut vc:i32=0;
 let mut vd:i32=rd(5,64,9,m);
 let mut ve:i32=rd(0,64,9,m);
 let mut vf:i32=0;
 let mut vg:i32=-(1);
 while (((va<8)as i32))!=0{
  vb=0;
  vc=0;
  while (((vb<8)as i32))!=0{
   vc=(((vc*13)+rd(((va*8)+vb),0,64,m))+6);
   vb=(vb+1);
  }
  wr(va,1603,10,vc,m);
  va=(va+1);
 }
 wr(8,1603,10,((((((ve+1)*16)+rd(1,64,9,m))+(2*rd(2,64,9,m)))+(4*rd(3,64,9,m)))+(8*rd(4,64,9,m))),m);
 if (c_valid(vd,m))!=0{
  vf=(vd-(8*ve));
  if ((((((((((((((((vf%8)>0)as i32))!=0)&&((c_valid((vf-1),m))!=0))as i32))!=0)&&((((rd((vf-1),0,64,m)==ve)as i32))!=0))as i32))!=0)&&((c_legal((vf-1),vd,5,m))!=0))as i32))!=0{
   vg=vd;
  }
  if ((((((((((((((((vf%8)<7)as i32))!=0)&&((c_valid((vf+1),m))!=0))as i32))!=0)&&((((rd((vf+1),0,64,m)==ve)as i32))!=0))as i32))!=0)&&((c_legal((vf+1),vd,5,m))!=0))as i32))!=0{
   vg=vd;
  }
 }
 wr(9,1603,10,vg,m);
 return 1;
 0;
}
fn c_remember(m:&mut[i32])->i32{
 let mut va:i32=0;
 let mut vb:i32=rd(8,64,9,m);
 c_position_key(m);
 if (((vb>=153)as i32))!=0{
  return 0;
 }
 for _ in 0..(10){
  wr(((vb*10)+va),73,1530,rd(va,1603,10,m),m);
  va=(va+1);
 }
 wr(8,64,9,(vb+1),m);
 return 1;
 0;
}
fn c_repetition(m:&mut[i32])->i32{
 let mut va:i32=0;
 let mut vb:i32=0;
 let mut vc:i32=0;
 let mut vd:i32=0;
 c_position_key(m);
 while (((va<rd(8,64,9,m))as i32))!=0{
  vb=0;
  vc=1;
  while (((((((vb<10)as i32))!=0)&&((vc)!=0))as i32))!=0{
   if (((rd(((va*10)+vb),73,1530,m)!=rd(vb,1603,10,m))as i32))!=0{
    vc=0;
   }
   vb=(vb+1);
  }
  if (vc)!=0{
   vd=(vd+1);
  }
  va=(va+1);
 }
 return vd;
 0;
}
fn c_dead_material(m:&mut[i32])->i32{
 let mut va:i32=0;
 let mut vb:i32=0;
 let mut vc:i32=0;
 let mut vd:i32=0;
 let mut ve:i32=-(1);
 let mut vf:i32=0;
 while (((va<64)as i32))!=0{
  vb=c_abs(rd(va,0,64,m),m);
  if (((((((((((vb==1)as i32))!=0)||((((vb==4)as i32))!=0))as i32))!=0)||((((vb==5)as i32))!=0))as i32))!=0{
   return 0;
  }
  if (((vb==2)as i32))!=0{
   vc=(vc+1);
   vd=(vd+1);
  }
  if (((vb==3)as i32))!=0{
   vc=(vc+1);
   vf=(((va%8)+(va/8))%2);
   if (((ve==-(1))as i32))!=0{
    ve=vf;
   }
   else{
    if (((ve!=vf)as i32))!=0{
     return 0;
    }
   }
  }
  va=(va+1);
 }
 if (((vc<=1)as i32))!=0{
  return 1;
 }
 return ((vd==0)as i32);
 0;
}
fn c_status(m:&mut[i32])->i32{
 let mut va:i32=c_check(rd(0,64,9,m),m);
 let mut vb:i32=c_has_moves(m);
 let mut vc:i32=0;
 if (((vb==0)as i32))!=0{
  if (va)!=0{
   return 2;
  }
  return 3;
 }
 if (c_dead_material(m))!=0{
  return 5;
 }
 vc=c_repetition(m);
 if (((((((rd(6,64,9,m)>=150)as i32))!=0)||((((vc>=5)as i32))!=0))as i32))!=0{
  return 6;
 }
 if (((((((rd(6,64,9,m)>=100)as i32))!=0)||((((vc>=3)as i32))!=0))as i32))!=0{
  return 4;
 }
 return va;
 0;
}
static mut BUF:[i32;1613]=[0;1613];
#[no_mangle] pub extern "C" fn alloc_mem()->*mut i32{core::ptr::addr_of_mut!(BUF).cast::<i32>()}
#[no_mangle]
pub extern "C" fn abs(ptr:*mut i32,len:usize,va:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_abs(va,m)
}
#[no_mangle]
pub extern "C" fn sign(ptr:*mut i32,len:usize,va:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_sign(va,m)
}
#[no_mangle]
pub extern "C" fn valid(ptr:*mut i32,len:usize,va:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_valid(va,m)
}
#[no_mangle]
pub extern "C" fn square(ptr:*mut i32,len:usize,va:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_square(va,m)
}
#[no_mangle]
pub extern "C" fn turn(ptr:*mut i32,len:usize)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_turn(m)
}
#[no_mangle]
pub extern "C" fn info(ptr:*mut i32,len:usize,va:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_info(va,m)
}
#[no_mangle]
pub extern "C" fn clear_position(ptr:*mut i32,len:usize,va:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_clear_position(va,m)
}
#[no_mangle]
pub extern "C" fn set_square(ptr:*mut i32,len:usize,va:i32,vb:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_set_square(va,vb,m)
}
#[no_mangle]
pub extern "C" fn set_info(ptr:*mut i32,len:usize,va:i32,vb:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_set_info(va,vb,m)
}
#[no_mangle]
pub extern "C" fn reset(ptr:*mut i32,len:usize)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_reset(m)
}
#[no_mangle]
pub extern "C" fn clear_path(ptr:*mut i32,len:usize,va:i32,vb:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_clear_path(va,vb,m)
}
#[no_mangle]
pub extern "C" fn attack(ptr:*mut i32,len:usize,va:i32,vb:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_attack(va,vb,m)
}
#[no_mangle]
pub extern "C" fn attacked(ptr:*mut i32,len:usize,va:i32,vb:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_attacked(va,vb,m)
}
#[no_mangle]
pub extern "C" fn king(ptr:*mut i32,len:usize,va:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_king(va,m)
}
#[no_mangle]
pub extern "C" fn check(ptr:*mut i32,len:usize,va:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_check(va,m)
}
#[no_mangle]
pub extern "C" fn castle(ptr:*mut i32,len:usize,va:i32,vb:i32,vc:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_castle(va,vb,vc,m)
}
#[no_mangle]
pub extern "C" fn pseudo(ptr:*mut i32,len:usize,va:i32,vb:i32,vc:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_pseudo(va,vb,vc,m)
}
#[no_mangle]
pub extern "C" fn legal(ptr:*mut i32,len:usize,va:i32,vb:i32,vc:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_legal(va,vb,vc,m)
}
#[no_mangle]
pub extern "C" fn play(ptr:*mut i32,len:usize,va:i32,vb:i32,vc:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_play(va,vb,vc,m)
}
#[no_mangle]
pub extern "C" fn piece_has_move(ptr:*mut i32,len:usize,va:i32)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_piece_has_move(va,m)
}
#[no_mangle]
pub extern "C" fn has_moves(ptr:*mut i32,len:usize)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_has_moves(m)
}
#[no_mangle]
pub extern "C" fn position_key(ptr:*mut i32,len:usize)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_position_key(m)
}
#[no_mangle]
pub extern "C" fn remember(ptr:*mut i32,len:usize)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_remember(m)
}
#[no_mangle]
pub extern "C" fn repetition(ptr:*mut i32,len:usize)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_repetition(m)
}
#[no_mangle]
pub extern "C" fn dead_material(ptr:*mut i32,len:usize)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_dead_material(m)
}
#[no_mangle]
pub extern "C" fn status(ptr:*mut i32,len:usize)->i32{
 let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};
 c_status(m)
}
