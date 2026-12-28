import React from 'react';
import {View,ScrollView} from 'react-native';
import {Link} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Example from '../../../packages/ui/src/components/scratch-card/Example';
export default function ScratchCardScreen(){const inset=useSafeAreaInsets();return <View style={{flex:1,backgroundColor:'#f3f0e9',paddingTop:inset.top+20,paddingBottom:inset.bottom+12}}><Link href='/' style={{marginHorizontal:24,color:'#4a5058'}}>← Components</Link><ScrollView contentContainerStyle={{flexGrow:1,justifyContent:'center',alignItems:'center'}}><Example/></ScrollView></View>;}
