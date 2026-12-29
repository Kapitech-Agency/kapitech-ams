import React from 'react';
import { Globe, Lock } from 'lucide-react';

/** Action, not current state: globe publishes; lock withdraws from public visibility.
 * The eye is reserved exclusively for viewing a record. */
export function CmsPublicationIcon({published,size=15}:{published:boolean;size?:number}){
 return published?<Lock size={size} aria-hidden="true"/>:<Globe size={size} aria-hidden="true"/>;
}
