# @mapconductor/vue-for-cesium

Cesium provider for the MapConductor Vue SDK. The map logic is
`@mapconductor/js-for-cesium`; this package adds `<CesiumMapView>` and
`useCesiumMapViewState()`.

```vue
<script setup lang="ts">
import { createGeoPoint, createMapCameraPosition } from '@mapconductor/js-sdk-core';
import { Marker } from '@mapconductor/js-sdk-vue';
import { CesiumDesign, CesiumMapView, useCesiumMapViewState } from '@mapconductor/vue-for-cesium';
import '@mapconductor/vue-for-cesium/style.css';

const tokyo = createGeoPoint({ latitude: 35.681, longitude: 139.767 });
const state = useCesiumMapViewState({
  mapDesignType: CesiumDesign.Default,
  cameraPosition: createMapCameraPosition({ position: tokyo, zoom: 12 }),
});
</script>

<template>
  <CesiumMapView :state="state" style="height: 400px">
    <Marker :position="tokyo" />
  </CesiumMapView>
</template>
```

Cesium loads its workers and assets at run time from `CESIUM_BASE_URL`: serve
`node_modules/cesium/Build/Cesium` and define the global (with Vite, see
`../examples/basic/vite.cesium.ts`).

Same props as react-for-cesium's `CesiumMapView`, except: `class` / `style`
go on the outer element (no `className` / `containerStyle`), callbacks can be
written as `@map-click`, `@camera-move-end`, ..., and the children are the
default slot. A full example is in `../examples/basic` (`?provider=cesium`).
