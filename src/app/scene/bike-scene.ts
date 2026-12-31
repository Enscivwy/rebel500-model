import { CUSTOM_ELEMENTS_SCHEMA, Component } from '@angular/core';
import { extend } from 'angular-three';
import { AmbientLight, DirectionalLight, HemisphereLight } from 'three';
import { BikeMount } from './bike-mount';
import { CameraRig } from './camera-rig';
import { DebugProbe } from './debug-probe';
import { MeasureMarkers } from './measure-markers';
import { PartPicking } from './part-picking';
import { RigDeform } from './rig-deform';

extend({ AmbientLight, DirectionalLight, HemisphereLight });

/**
 * The scene graph: soft studio light (no shadows), the orbit rig (no auto-spin), the
 * bike's batched parts, the rig's flexible lines, measure markers, picking and the
 * debug stats probe.
 */
@Component({
  selector: 'app-bike-scene',
  imports: [BikeMount, CameraRig, DebugProbe, MeasureMarkers, PartPicking, RigDeform],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <ngt-hemisphere-light [intensity]="1.05" [color]="'#eef2f6'" [groundColor]="'#5d646c'" />
    <ngt-ambient-light [intensity]="0.35" />
    <ngt-directional-light [position]="[2.5, 4, -3]" [intensity]="1.7" />
    <ngt-directional-light [position]="[-3, 1.5, 2]" [intensity]="0.75" />
    <app-camera-rig />
    <app-bike-mount />
    <app-rig-deform />
    <app-measure-markers />
    <app-part-picking />
    <app-debug-probe />
  `,
})
export class BikeScene {}
