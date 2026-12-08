const Nav=require('../../services/navigation');
Page({back(){Nav.back(this,'/pages/home/index');},home(){Nav.open(this,'/pages/home/index');}});