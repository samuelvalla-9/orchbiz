import { Routes } from '@angular/router';
import { LaCremePreorderComponent } from './lacreme-preorder/lacreme-preorder';

export const routes: Routes = [
  { path: 'lacreme', component: LaCremePreorderComponent },
  { path: 'lacreme/kitchen', component: LaCremePreorderComponent }
];
