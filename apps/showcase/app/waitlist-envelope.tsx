import React from 'react';
import {View,ScrollView} from 'react-native';
import {Link} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Example from '../../../packages/ui/src/components/waitlist-envelope/Example';
export default function WaitlistEnvelopeScreen(){const inset=useSafeAreaInsets();return <View style={{flex:1,backgroundColor:'#f4f1e8',paddingTop:inset.top+20,paddingBottom:inset.bottom+12}}><Link href='/' style={{marginHorizontal:24,color:'#6b4f22'}}>← Components</Link><ScrollView contentContainerStyle={{flexGrow:1,justifyContent:'center',alignItems:'center'}}><Example/></ScrollView></View>;}
