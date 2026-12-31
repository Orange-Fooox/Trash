mem=[0]*1613
def rd(i,o,n,m):
 assert 0<=i<n
 return m[o+i]
def wr(i,o,n,v,m):
 assert 0<=i<n
 m[o+i]=v
def c_abs(va,m):
 if (int(va<0))!=0:
  return -(va)
 return va
def c_sign(va,m):
 if (int(va>0))!=0:
  return 1
 if (int(va<0))!=0:
  return -(1)
 return 0
def c_valid(va,m):
 return int(((int(va>=0))!=0) and ((int(va<64))!=0))
def c_square(va,m):
 if (int(c_valid(va,m)==0))!=0:
  return 0
 return rd(va,0,64,m)
def c_turn(m):
 return rd(0,64,9,m)
def c_info(va,m):
 if (int(((int(va>=0))!=0) and ((int(va<9))!=0)))!=0:
  return rd(va,64,9,m)
 return 0
def c_clear_position(va,m):
 vb=0
 for _ in range(64):
  wr(vb,0,64,0,m)
  vb=(vb+1)
 vb=0
 for _ in range(9):
  wr(vb,64,9,0,m)
  vb=(vb+1)
 wr(0,64,9,va,m)
 wr(5,64,9,-(1),m)
 wr(7,64,9,1,m)
 return 1
def c_set_square(va,vb,m):
 if (int(((int(c_valid(va,m)==0))!=0) or ((int(c_abs(vb,m)>6))!=0)))!=0:
  return 0
 wr(va,0,64,vb,m)
 return 1
def c_set_info(va,vb,m):
 if (int(((int(va<0))!=0) or ((int(va>=9))!=0)))!=0:
  return 0
 wr(va,64,9,vb,m)
 return 1
def c_reset(m):
 c_clear_position(1,m)
 wr(0,0,64,4,m)
 wr(1,0,64,2,m)
 wr(2,0,64,3,m)
 wr(3,0,64,5,m)
 wr(4,0,64,6,m)
 wr(5,0,64,3,m)
 wr(6,0,64,2,m)
 wr(7,0,64,4,m)
 wr(56,0,64,-(4),m)
 wr(57,0,64,-(2),m)
 wr(58,0,64,-(3),m)
 wr(59,0,64,-(5),m)
 wr(60,0,64,-(6),m)
 wr(61,0,64,-(3),m)
 wr(62,0,64,-(2),m)
 wr(63,0,64,-(4),m)
 va=0
 for _ in range(8):
  wr((8+va),0,64,1,m)
  wr((48+va),0,64,-(1),m)
  va=(va+1)
 wr(1,64,9,1,m)
 wr(2,64,9,1,m)
 wr(3,64,9,1,m)
 wr(4,64,9,1,m)
 c_remember(m)
 return 1
def c_clear_path(va,vb,m):
 vc=((vb%8)-(va%8))
 vd=((vb//8)-(va//8))
 ve=(c_sign(vc,m)+(8*c_sign(vd,m)))
 vf=(va+ve)
 if (int(ve==0))!=0:
  return 0
 while (int(vf!=vb))!=0:
  if (int(((int(c_valid(vf,m)==0))!=0) or ((int(rd(vf,0,64,m)!=0))!=0)))!=0:
   return 0
  vf=(vf+ve)
 return 1
def c_attack(va,vb,m):
 if (int(((int(((int(c_valid(va,m)==0))!=0) or ((int(c_valid(vb,m)==0))!=0)))!=0) or ((int(va==vb))!=0)))!=0:
  return 0
 vc=rd(va,0,64,m)
 vd=c_abs(vc,m)
 ve=((vb%8)-(va%8))
 vf=((vb//8)-(va//8))
 vg=c_abs(ve,m)
 vh=c_abs(vf,m)
 if (int(vd==0))!=0:
  return 0
 if (int(vd==1))!=0:
  return int(((int(vg==1))!=0) and ((int(vf==c_sign(vc,m)))!=0))
 if (int(vd==2))!=0:
  return int(((int(((int(vg==2))!=0) and ((int(vh==1))!=0)))!=0) or ((int(((int(vg==1))!=0) and ((int(vh==2))!=0)))!=0))
 if (int(vd==6))!=0:
  return int(((int(vg<=1))!=0) and ((int(vh<=1))!=0))
 if (int(((int(vd==3))!=0) and ((int(vg==vh))!=0)))!=0:
  return c_clear_path(va,vb,m)
 if (int(((int(vd==4))!=0) and ((int(((int(vg==0))!=0) or ((int(vh==0))!=0)))!=0)))!=0:
  return c_clear_path(va,vb,m)
 if (int(((int(vd==5))!=0) and ((int(((int(((int(vg==vh))!=0) or ((int(vg==0))!=0)))!=0) or ((int(vh==0))!=0)))!=0)))!=0:
  return c_clear_path(va,vb,m)
 return 0
def c_attacked(va,vb,m):
 vc=0
 while (int(vc<64))!=0:
  if (int(((int(c_sign(rd(vc,0,64,m),m)==vb))!=0) and ((c_attack(vc,va,m))!=0)))!=0:
   return 1
  vc=(vc+1)
 return 0
def c_king(va,m):
 vb=0
 while (int(vb<64))!=0:
  if (int(rd(vb,0,64,m)==(6*va)))!=0:
   return vb
  vb=(vb+1)
 return -(1)
def c_check(va,m):
 vb=c_king(va,m)
 if (int(vb<0))!=0:
  return 1
 return c_attacked(vb,-(va),m)
def c_castle(va,vb,vc,m):
 vd=0
 ve=1
 if (int(vc<0))!=0:
  vd=56
  ve=3
 if (int(((int(((int(va!=(vd+4)))!=0) or ((int(rd(va,0,64,m)!=(6*vc)))!=0)))!=0) or ((c_attacked(va,-(vc),m))!=0)))!=0:
  return 0
 if (int(vb==(vd+6)))!=0:
  if (int(((int(((int(((int(rd(ve,64,9,m)==0))!=0) or ((int(rd((vd+7),0,64,m)!=(4*vc)))!=0)))!=0) or ((int(rd((vd+5),0,64,m)!=0))!=0)))!=0) or ((int(rd((vd+6),0,64,m)!=0))!=0)))!=0:
   return 0
  return int(((int(c_attacked((vd+5),-(vc),m)==0))!=0) and ((int(c_attacked((vd+6),-(vc),m)==0))!=0))
 if (int(vb==(vd+2)))!=0:
  if (int(((int(((int(((int(((int(rd((ve+1),64,9,m)==0))!=0) or ((int(rd(vd,0,64,m)!=(4*vc)))!=0)))!=0) or ((int(rd((vd+1),0,64,m)!=0))!=0)))!=0) or ((int(rd((vd+2),0,64,m)!=0))!=0)))!=0) or ((int(rd((vd+3),0,64,m)!=0))!=0)))!=0:
   return 0
  return int(((int(c_attacked((vd+3),-(vc),m)==0))!=0) and ((int(c_attacked((vd+2),-(vc),m)==0))!=0))
 return 0
def c_pseudo(va,vb,vc,m):
 if (int(((int(((int(c_valid(va,m)==0))!=0) or ((int(c_valid(vb,m)==0))!=0)))!=0) or ((int(va==vb))!=0)))!=0:
  return 0
 vd=rd(va,0,64,m)
 ve=rd(vb,0,64,m)
 vf=rd(0,64,9,m)
 vg=c_abs(vd,m)
 vh=((vb%8)-(va%8))
 vi=((vb//8)-(va//8))
 vj=c_abs(vh,m)
 if (int(((int(((int(((int(vd==0))!=0) or ((int(c_sign(vd,m)!=vf))!=0)))!=0) or ((int(c_sign(ve,m)==vf))!=0)))!=0) or ((int(c_abs(ve,m)==6))!=0)))!=0:
  return 0
 if (int(vg==1))!=0:
  if (int(((int((vb//8)==0))!=0) or ((int((vb//8)==7))!=0)))!=0:
   if (int(((int(vc<2))!=0) or ((int(vc>5))!=0)))!=0:
    return 0
  if (int(((int(vh==0))!=0) and ((int(ve==0))!=0)))!=0:
   if (int(vi==vf))!=0:
    return 1
   if (int(((int(((int(vi==(2*vf)))!=0) and ((int(((int(((int(vf==1))!=0) and ((int((va//8)==1))!=0)))!=0) or ((int(((int(vf==-(1)))!=0) and ((int((va//8)==6))!=0)))!=0)))!=0)))!=0) and ((int(rd((va+(8*vf)),0,64,m)==0))!=0)))!=0:
    return 1
   return 0
  if (int(((int(vj==1))!=0) and ((int(vi==vf))!=0)))!=0:
   if (int(((int(ve!=0))!=0) and ((int(c_sign(ve,m)==-(vf)))!=0)))!=0:
    return 1
   if (int(((int(((int(ve==0))!=0) and ((int(vb==rd(5,64,9,m)))!=0)))!=0) and ((int(rd((vb-(8*vf)),0,64,m)==-(vf)))!=0)))!=0:
    return 1
  return 0
 if (int(((int(((int(vg==6))!=0) and ((int(vj==2))!=0)))!=0) and ((int(vi==0))!=0)))!=0:
  return c_castle(va,vb,vf,m)
 return c_attack(va,vb,m)
def c_legal(va,vb,vc,m):
 if (int(c_pseudo(va,vb,vc,m)==0))!=0:
  return 0
 vd=rd(va,0,64,m)
 ve=rd(vb,0,64,m)
 vf=rd(0,64,9,m)
 vg=-(1)
 vh=0
 vi=-(1)
 vj=-(1)
 vk=0
 vl=0
 vm=0
 if (int(((int(((int(c_abs(vd,m)==1))!=0) and ((int(ve==0))!=0)))!=0) and ((int((va%8)!=(vb%8)))!=0)))!=0:
  vg=(vb-(8*vf))
  vh=rd(vg,0,64,m)
  wr(vg,0,64,0,m)
 if (int(((int(c_abs(vd,m)==6))!=0) and ((int(c_abs((vb-va),m)==2))!=0)))!=0:
  if (int(vb>va))!=0:
   vi=(va+3)
   vj=(va+1)
  else:
   vi=(va-4)
   vj=(va-1)
  vk=rd(vi,0,64,m)
  vl=rd(vj,0,64,m)
  wr(vi,0,64,0,m)
  wr(vj,0,64,vk,m)
 wr(va,0,64,0,m)
 wr(vb,0,64,vd,m)
 if (int(((int(c_abs(vd,m)==1))!=0) and ((int(((int((vb//8)==0))!=0) or ((int((vb//8)==7))!=0)))!=0)))!=0:
  wr(vb,0,64,(vc*vf),m)
 vm=int(c_check(vf,m)==0)
 wr(va,0,64,vd,m)
 wr(vb,0,64,ve,m)
 if (int(vg>=0))!=0:
  wr(vg,0,64,vh,m)
 if (int(vi>=0))!=0:
  wr(vi,0,64,vk,m)
  wr(vj,0,64,vl,m)
 return vm
def c_play(va,vb,vc,m):
 if (int(c_legal(va,vb,vc,m)==0))!=0:
  return 0
 vd=rd(va,0,64,m)
 ve=rd(vb,0,64,m)
 vf=rd(0,64,9,m)
 vg=0
 vh=0
 vi=0
 if (int(((int(((int(c_abs(vd,m)==1))!=0) and ((int(ve==0))!=0)))!=0) and ((int((va%8)!=(vb%8)))!=0)))!=0:
  vi=(vb-(8*vf))
  ve=rd(vi,0,64,m)
  wr(vi,0,64,0,m)
 if (int(c_abs(vd,m)==6))!=0:
  if (int(vf==1))!=0:
   wr(1,64,9,0,m)
   wr(2,64,9,0,m)
  else:
   wr(3,64,9,0,m)
   wr(4,64,9,0,m)
  if (int(c_abs((vb-va),m)==2))!=0:
   if (int(vb>va))!=0:
    vg=(va+3)
    vh=(va+1)
   else:
    vg=(va-4)
    vh=(va-1)
   wr(vh,0,64,rd(vg,0,64,m),m)
   wr(vg,0,64,0,m)
 if (int(((int(va==0))!=0) or ((int(vb==0))!=0)))!=0:
  wr(2,64,9,0,m)
 if (int(((int(va==7))!=0) or ((int(vb==7))!=0)))!=0:
  wr(1,64,9,0,m)
 if (int(((int(va==56))!=0) or ((int(vb==56))!=0)))!=0:
  wr(4,64,9,0,m)
 if (int(((int(va==63))!=0) or ((int(vb==63))!=0)))!=0:
  wr(3,64,9,0,m)
 wr(va,0,64,0,m)
 wr(vb,0,64,vd,m)
 if (int(((int(c_abs(vd,m)==1))!=0) and ((int(((int((vb//8)==0))!=0) or ((int((vb//8)==7))!=0)))!=0)))!=0:
  wr(vb,0,64,(vc*vf),m)
 wr(5,64,9,-(1),m)
 if (int(((int(c_abs(vd,m)==1))!=0) and ((int(c_abs((vb-va),m)==16))!=0)))!=0:
  wr(5,64,9,((va+vb)//2),m)
 if (int(((int(c_abs(vd,m)==1))!=0) or ((int(ve!=0))!=0)))!=0:
  wr(6,64,9,0,m)
 else:
  wr(6,64,9,(rd(6,64,9,m)+1),m)
 if (int(vf==-(1)))!=0:
  wr(7,64,9,(rd(7,64,9,m)+1),m)
 wr(0,64,9,-(vf),m)
 if (int(((int(c_abs(vd,m)==1))!=0) or ((int(ve!=0))!=0)))!=0:
  wr(8,64,9,0,m)
 c_remember(m)
 return 1
def c_piece_has_move(va,m):
 vb=c_abs(rd(va,0,64,m),m)
 vc=rd(0,64,9,m)
 vd=(va%8)
 ve=(va//8)
 vf=-(1)
 vg=-(1)
 vh=0
 vi=0
 vj=0
 vk=0
 vl=0
 if (int(vb==1))!=0:
  if (int(((c_legal(va,(va+(8*vc)),5,m))!=0) or ((c_legal(va,(va+(16*vc)),5,m))!=0)))!=0:
   return 1
  if (int(((int(vd>0))!=0) and ((c_legal(va,((va+(8*vc))-1),5,m))!=0)))!=0:
   return 1
  if (int(((int(vd<7))!=0) and ((c_legal(va,((va+(8*vc))+1),5,m))!=0)))!=0:
   return 1
  return 0
 if (int(vb==2))!=0:
  vf=-(2)
  while (int(vf<=2))!=0:
   vg=-(2)
   while (int(vg<=2))!=0:
    if (int((c_abs(vf,m)*c_abs(vg,m))==2))!=0:
     vh=(vd+vf)
     vi=(ve+vg)
     if (int(((int(((int(((int(((int(vh>=0))!=0) and ((int(vh<8))!=0)))!=0) and ((int(vi>=0))!=0)))!=0) and ((int(vi<8))!=0)))!=0) and ((c_legal(va,((vi*8)+vh),5,m))!=0)))!=0:
      return 1
    vg=(vg+1)
   vf=(vf+1)
  return 0
 if (int(((int(vb==6))!=0) and ((int(((c_legal(va,(va+2),5,m))!=0) or ((c_legal(va,(va-2),5,m))!=0)))!=0)))!=0:
  return 1
 while (int(vf<=1))!=0:
  vg=-(1)
  while (int(vg<=1))!=0:
   if (int(((int(((int(vf!=0))!=0) or ((int(vg!=0))!=0)))!=0) and ((int(((int(((int(((int(vb==5))!=0) or ((int(vb==6))!=0)))!=0) or ((int(((int(((int(vb==3))!=0) and ((int(c_abs(vf,m)==1))!=0)))!=0) and ((int(c_abs(vg,m)==1))!=0)))!=0)))!=0) or ((int(((int(vb==4))!=0) and ((int(((int(vf==0))!=0) or ((int(vg==0))!=0)))!=0)))!=0)))!=0)))!=0:
    vk=1
    vl=0
    while (int(((int(vk<=7))!=0) and ((int(vl==0))!=0)))!=0:
     vh=(vd+(vf*vk))
     vi=(ve+(vg*vk))
     if (int(((int(((int(((int(vh<0))!=0) or ((int(vh>=8))!=0)))!=0) or ((int(vi<0))!=0)))!=0) or ((int(vi>=8))!=0)))!=0:
      vl=1
     else:
      vj=((vi*8)+vh)
      if (c_legal(va,vj,5,m))!=0:
       return 1
      if (int(((int(rd(vj,0,64,m)!=0))!=0) or ((int(vb==6))!=0)))!=0:
       vl=1
     vk=(vk+1)
   vg=(vg+1)
  vf=(vf+1)
 return 0
def c_has_moves(m):
 va=0
 while (int(va<64))!=0:
  if (int(((int(c_sign(rd(va,0,64,m),m)==rd(0,64,9,m)))!=0) and ((c_piece_has_move(va,m))!=0)))!=0:
   return 1
  va=(va+1)
 return 0
def c_position_key(m):
 va=0
 vb=0
 vc=0
 vd=rd(5,64,9,m)
 ve=rd(0,64,9,m)
 vf=0
 vg=-(1)
 while (int(va<8))!=0:
  vb=0
  vc=0
  while (int(vb<8))!=0:
   vc=(((vc*13)+rd(((va*8)+vb),0,64,m))+6)
   vb=(vb+1)
  wr(va,1603,10,vc,m)
  va=(va+1)
 wr(8,1603,10,((((((ve+1)*16)+rd(1,64,9,m))+(2*rd(2,64,9,m)))+(4*rd(3,64,9,m)))+(8*rd(4,64,9,m))),m)
 if (c_valid(vd,m))!=0:
  vf=(vd-(8*ve))
  if (int(((int(((int(((int((vf%8)>0))!=0) and ((c_valid((vf-1),m))!=0)))!=0) and ((int(rd((vf-1),0,64,m)==ve))!=0)))!=0) and ((c_legal((vf-1),vd,5,m))!=0)))!=0:
   vg=vd
  if (int(((int(((int(((int((vf%8)<7))!=0) and ((c_valid((vf+1),m))!=0)))!=0) and ((int(rd((vf+1),0,64,m)==ve))!=0)))!=0) and ((c_legal((vf+1),vd,5,m))!=0)))!=0:
   vg=vd
 wr(9,1603,10,vg,m)
 return 1
def c_remember(m):
 va=0
 vb=rd(8,64,9,m)
 c_position_key(m)
 if (int(vb>=153))!=0:
  return 0
 for _ in range(10):
  wr(((vb*10)+va),73,1530,rd(va,1603,10,m),m)
  va=(va+1)
 wr(8,64,9,(vb+1),m)
 return 1
def c_repetition(m):
 va=0
 vb=0
 vc=0
 vd=0
 c_position_key(m)
 while (int(va<rd(8,64,9,m)))!=0:
  vb=0
  vc=1
  while (int(((int(vb<10))!=0) and ((vc)!=0)))!=0:
   if (int(rd(((va*10)+vb),73,1530,m)!=rd(vb,1603,10,m)))!=0:
    vc=0
   vb=(vb+1)
  if (vc)!=0:
   vd=(vd+1)
  va=(va+1)
 return vd
def c_dead_material(m):
 va=0
 vb=0
 vc=0
 vd=0
 ve=-(1)
 vf=0
 while (int(va<64))!=0:
  vb=c_abs(rd(va,0,64,m),m)
  if (int(((int(((int(vb==1))!=0) or ((int(vb==4))!=0)))!=0) or ((int(vb==5))!=0)))!=0:
   return 0
  if (int(vb==2))!=0:
   vc=(vc+1)
   vd=(vd+1)
  if (int(vb==3))!=0:
   vc=(vc+1)
   vf=(((va%8)+(va//8))%2)
   if (int(ve==-(1)))!=0:
    ve=vf
   else:
    if (int(ve!=vf))!=0:
     return 0
  va=(va+1)
 if (int(vc<=1))!=0:
  return 1
 return int(vd==0)
def c_status(m):
 va=c_check(rd(0,64,9,m),m)
 vb=c_has_moves(m)
 vc=0
 if (int(vb==0))!=0:
  if (va)!=0:
   return 2
  return 3
 if (c_dead_material(m))!=0:
  return 5
 vc=c_repetition(m)
 if (int(((int(rd(6,64,9,m)>=150))!=0) or ((int(vc>=5))!=0)))!=0:
  return 6
 if (int(((int(rd(6,64,9,m)>=100))!=0) or ((int(vc>=3))!=0)))!=0:
  return 4
 return va
def abs(va):
 return c_abs(va,mem)
def sign(va):
 return c_sign(va,mem)
def valid(va):
 return c_valid(va,mem)
def square(va):
 return c_square(va,mem)
def turn():
 return c_turn(mem)
def info(va):
 return c_info(va,mem)
def clear_position(va):
 return c_clear_position(va,mem)
def set_square(va,vb):
 return c_set_square(va,vb,mem)
def set_info(va,vb):
 return c_set_info(va,vb,mem)
def reset():
 return c_reset(mem)
def clear_path(va,vb):
 return c_clear_path(va,vb,mem)
def attack(va,vb):
 return c_attack(va,vb,mem)
def attacked(va,vb):
 return c_attacked(va,vb,mem)
def king(va):
 return c_king(va,mem)
def check(va):
 return c_check(va,mem)
def castle(va,vb,vc):
 return c_castle(va,vb,vc,mem)
def pseudo(va,vb,vc):
 return c_pseudo(va,vb,vc,mem)
def legal(va,vb,vc):
 return c_legal(va,vb,vc,mem)
def play(va,vb,vc):
 return c_play(va,vb,vc,mem)
def piece_has_move(va):
 return c_piece_has_move(va,mem)
def has_moves():
 return c_has_moves(mem)
def position_key():
 return c_position_key(mem)
def remember():
 return c_remember(mem)
def repetition():
 return c_repetition(mem)
def dead_material():
 return c_dead_material(mem)
def status():
 return c_status(mem)
