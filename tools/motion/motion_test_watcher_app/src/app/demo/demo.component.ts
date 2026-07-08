/*
 * Copyright 2026 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { GraphComponent } from '../../timeline/graph/graph.component';
import { GraphDataPoint, MotionDataProcessor, RawMotionData } from '../../lib/graph-renderer';
import { DataSource } from '../../model/golden';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatCardModule } from '@angular/material/card';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [CommonModule, GraphComponent, MatToolbarModule, MatCardModule],
  template: `
    <mat-toolbar color="primary" class="shadow-md sticky top-0 z-50">
      <span>Graph Renderer Demo</span>
    </mat-toolbar>

    <div class="p-6 bg-gray-100 min-h-screen">

      <div class="mb-10">
        <h2 class="text-2xl font-bold text-gray-800 mb-4 flex items-center">
          <span class="w-2 h-8 bg-rose-600 rounded mr-3"></span>
          1. Heterogeneous mix
        </h2>
        <p class="text-gray-500 mb-6 -mt-2">Verifying Int, Float, String, and Boolean (True/False) all within the same stream.</p>

        <div class="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
          <div class="p-6">
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div class="lg:col-span-1">
                <h4 class="text-xs font-bold text-gray-400 uppercase mb-3">Input JSON</h4>
                <pre class="bg-gray-900 text-gray-300 p-4 rounded-xl text-[10px] overflow-x-auto"><code>{{ultimateMixRaw | json}}</code></pre>
              </div>
              <div class="lg:col-span-2">
                <h4 class="text-xs font-bold text-gray-400 uppercase mb-3">Unified Graph (Literal Types)</h4>
                <div class="border border-gray-100 rounded-xl p-4 bg-gray-50/50 h-[300px]">
                  <app-graph
                    [data]="ultimateMixProcessed.alignedData.get('multi_type_stream')!"
                    featureName="multi_type_stream"
                    [dataSource]="dataSource"
                    [isExpanded]="true">
                  </app-graph>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="mb-10">
        <h2 class="text-2xl font-bold text-gray-800 mb-4 flex items-center">
          <span class="w-2 h-8 bg-green-500 rounded mr-3"></span>
          2. String & Categorical States
        </h2>
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <ng-container *ngFor="let p of stringPermutations">
            <mat-card class="p-4 border-l-4" [ngClass]="p.borderClass">
              <h3 class="text-sm font-bold text-gray-500 uppercase tracking-wider mb-2">{{p.title}}</h3>
              <app-graph [data]="p.data" [featureName]="p.feature" [dataSource]="dataSource"></app-graph>
            </mat-card>
          </ng-container>
        </div>
      </div>
      <div class="mb-10">
        <h2 class="text-2xl font-bold text-gray-800 mb-4 flex items-center">
          <span class="w-2 h-8 bg-blue-600 rounded mr-3"></span>
          3. Numeric & Logical Basics
        </h2>
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <ng-container *ngFor="let p of basicPermutations">
            <mat-card class="p-4 border-l-4" [ngClass]="p.borderClass">
              <h3 class="text-sm font-bold text-gray-500 uppercase tracking-wider mb-2">{{p.title}}</h3>
              <app-graph [data]="p.data" [featureName]="p.feature" [dataSource]="dataSource"></app-graph>
            </mat-card>
          </ng-container>
        </div>
      </div>
      <div class="mb-10">
        <h2 class="text-2xl font-bold text-gray-800 mb-4 flex items-center">
          <span class="w-2 h-8 bg-purple-600 rounded mr-3"></span>
          4. Complex Flattening (Nesting & Arrays)
        </h2>
        <div class="space-y-8">
          <ng-container *ngFor="let section of complexSections">
            <div class="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
              <div class="bg-gray-50 px-6 py-4 border-b border-gray-200">
                <h3 class="font-bold text-gray-700">{{section.title}}</h3>
              </div>
              <div class="p-6">
                <div class="grid grid-cols-1 lg:grid-cols-3 gap-8">
                  <div class="lg:col-span-1">
                    <pre class="bg-gray-900 text-gray-300 p-4 rounded-xl text-[10px] overflow-x-auto max-h-[300px]"><code>{{section.rawJson | json}}</code></pre>
                  </div>
                  <div class="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div *ngFor="let fName of section.processed.featureNames" class="border border-gray-100 rounded-xl p-3 bg-gray-50/50">
                      <div class="text-[10px] font-bold text-blue-500 mb-2 truncate">{{fName}}</div>
                      <app-graph [data]="section.processed.alignedData.get(fName)!" [featureName]="fName" [dataSource]="dataSource"></app-graph>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </ng-container>
        </div>
      </div>
      <div class="mb-10">
        <h2 class="text-2xl font-bold text-gray-800 mb-4 flex items-center">
          <span class="w-2 h-8 bg-orange-600 rounded mr-3"></span>
          5. Error Sequence (Back-to-Back)
        </h2>
        <p class="text-gray-500 mb-6 -mt-2">Testing consecutive occurrences of not_found, NaN, null, and undefined.</p>

        <div class="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
          <div class="p-6">
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div class="lg:col-span-1">
                <h4 class="text-xs font-bold text-gray-400 uppercase mb-3">Input JSON</h4>
                <pre class="bg-gray-900 text-gray-300 p-4 rounded-xl text-[10px] overflow-x-auto"><code>{{errorSequenceRaw | json}}</code></pre>
              </div>
              <div class="lg:col-span-2">
                <h4 class="text-xs font-bold text-gray-400 uppercase mb-3">Resulting Graph (Multiple Gaps)</h4>
                <div class="border border-gray-100 rounded-xl p-4 bg-gray-50/50 h-[300px]">
                  <app-graph
                    [data]="errorSequenceProcessed.alignedData.get('error_sequence')!"
                    featureName="error_sequence"
                    [dataSource]="dataSource"
                    [isExpanded]="true">
                  </app-graph>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="mb-10">
        <h2 class="text-2xl font-bold text-gray-800 mb-4 flex items-center">
          <span class="w-2 h-8 bg-black rounded mr-3"></span>
          6. Performance (1000 Points)
        </h2>
        <mat-card class="p-4 border-l-4 border-black">
          <app-graph [data]="highDensity" featureName="stress_1000" [dataSource]="dataSource" [isExpanded]="true"></app-graph>
        </mat-card>
      </div>

      <div class="mb-10">
        <h2 class="text-2xl font-bold text-gray-800 mb-4 flex items-center">
          <span class="w-2 h-8 bg-amber-500 rounded mr-3"></span>
          7. NaN & Special Comparisons
        </h2>
        <p class="text-gray-500 mb-6 -mt-2">Verifying explicit comparison, alignment, and display of various NaN, String "NaN", Null, and Undefined permutations.</p>
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <ng-container *ngFor="let p of nanPermutations">
            <mat-card class="p-4 border-l-4" [ngClass]="p.borderClass">
              <h3 class="text-sm font-bold text-gray-500 uppercase tracking-wider mb-2">{{p.title}}</h3>
              <app-graph [data]="p.data" [featureName]="p.feature" [dataSource]="dataSource"></app-graph>
            </mat-card>
          </ng-container>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; }
    mat-card { border-radius: 12px; transition: all 0.2s; }
    mat-card:hover { transform: translateY(-2px); box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1); }
  `]
})
export class DemoComponent implements OnInit {
  dataSource = DataSource.USER;

  ultimateMixRaw: any;
  ultimateMixProcessed: any;
  stringPermutations: any[] = [];
  basicPermutations: any[] = [];
  complexSections: any[] = [];
  errorSequenceRaw: any;
  errorSequenceProcessed: any;
  highDensity: GraphDataPoint[] = [];
  nanPermutations: any[] = [];

  ngOnInit() {
    this.generateUltimateMix();
    this.generateStringData();
    this.generateBasics();
    this.generateComplexStructures();
    this.generateErrorSequence();
    this.generateStressTests();
    this.generateNaNComparisons();
  }

  private generateUltimateMix() {
    const raw: RawMotionData = {
      frame_ids: [0, 16, 32, 48, 64, 80, 96, 112, 128],
      features: [{
        name: 'multi_type_stream',
        type: 'mixed',
        data_points: [
          10,          // Integer
          25.5,        // Float
          true,        // Boolean
          "ACTIVE",    // String
          false,       // Boolean
          null,        // Null
          "NaN",       // NaN
          0.001,       // Tiny Float
          "ERROR_VAL"  // Mismatch potential
        ]
      }]
    };
    const expected: RawMotionData = {
      frame_ids: [0, 16, 32, 48, 64, 80, 96, 112, 128],
      features: [{
        name: 'multi_type_stream',
        type: 'mixed',
        data_points: [10, 25.5, true, "ACTIVE", false, null, "NaN", 0.001, "OK"]
      }]
    };
    this.ultimateMixRaw = raw.features[0];
    this.ultimateMixProcessed = MotionDataProcessor.process(raw, expected);
  }

  private generateStringData() {
    this.stringPermutations = [
      {
        title: 'Status: Lifecycle',
        feature: 'view_lifecycle',
        borderClass: 'border-green-500',
        data: this.createSeries(20,
          (i) => ['INITIALIZING', 'RESUMED', 'STOPPED'][Math.floor(i / 7) % 3],
          (i) => ['INITIALIZING', 'RESUMED', 'STOPPED'][Math.floor(i / 7) % 3]
        )
      },
      {
        title: 'ID Set: High Cardinality',
        feature: 'window_id',
        borderClass: 'border-emerald-600',
        data: this.createSeries(20, (i) => `ID_0x${(i * 100).toString(16)}`, (i) => `ID_0x${(i * 100).toString(16)}`)
      },
      {
        title: 'Categorical Mismatch',
        feature: 'nav_mode',
        borderClass: 'border-red-400',
        data: this.createSeries(20, (i) => i > 10 ? 'GESTURE' : 'BUTTON', (i) => 'BUTTON')
      }
    ];
  }

  private generateBasics() {
    this.basicPermutations = [
      {
        title: 'Numeric: Perfect Match',
        feature: 'alpha',
        borderClass: 'border-blue-500',
        data: this.createSeries(30, (i) => 100 + Math.sin(i / 3) * 50, (i) => 100 + Math.sin(i / 3) * 50)
      },
      {
        title: 'Numeric: Mismatch Spike',
        feature: 'translationX',
        borderClass: 'border-red-500',
        data: this.createSeries(30, (i) => i > 10 && i < 20 ? 200 : 50, (i) => 50)
      },
      {
        title: 'Boolean: Literal Toggle',
        feature: 'is_visible',
        borderClass: 'border-indigo-500',
        data: this.createSeries(20, (i) => i % 4 < 2, (i) => i % 4 < 2)
      },
      {
        title: 'Sparse: NaN & Nulls',
        feature: 'rotation',
        borderClass: 'border-orange-500',
        data: Array.from({ length: 30 }, (_, i) => ({
          frameId: i * 16, label: i * 16,
          actualValue: i % 7 === 0 ? null : (i % 5 === 0 ? NaN : Math.random() * 100),
          expectedValue: Math.random() * 100
        }))
      },
      {
        title: 'Numeric: FP Noise (Pass)',
        feature: 'scale',
        borderClass: 'border-yellow-500',
        data: this.createSeries(30, (i) => 1.0000001, (i) => 1.0)
      },
      {
        title: 'Range: Tiny Decimals',
        feature: 'opacity',
        borderClass: 'border-cyan-600',
        data: this.createSeries(30, (i) => 0.0001 * i, (i) => 0.0001 * i)
      }
    ];
  }

  private generateComplexStructures() {
    const nestedRaw: RawMotionData = {
      frame_ids: [0, 16],
      features: [{
        name: 'nested',
        type: 'obj',
        data_points: [{ pos: { x: 1, y: 2 }, ok: true }, { pos: { x: 5, y: 10 }, ok: false }]
      }]
    };
    const arrayRaw: RawMotionData = {
      frame_ids: [0, 16],
      features: [{
        name: 'matrix',
        type: 'arr',
        data_points: [[1, 2], [3, 4]]
      }]
    };
    const notFoundRaw: RawMotionData = {
      frame_ids: [0, 16, 32],
      features: [{
        name: 'presence',
        type: 'obj',
        data_points: [{ v: 10 }, { type: 'not_found' }, { v: 20 }]
      }]
    };
    this.complexSections = [
      { title: 'Recursive Object Nesting', rawJson: nestedRaw.features[0], processed: MotionDataProcessor.process(nestedRaw, nestedRaw) },
      { title: 'Array Indexing [0], [1]...', rawJson: arrayRaw.features[0], processed: MotionDataProcessor.process(arrayRaw, arrayRaw) },
      { title: 'Structural Presence (Not Found)', rawJson: notFoundRaw.features[0], processed: MotionDataProcessor.process(notFoundRaw, notFoundRaw) }
    ];
  }

  private generateErrorSequence() {
    const raw: RawMotionData = {
      frame_ids: [0, 16, 32, 48, 64, 80, 96, 112, 128, 144, 160],
      features: [{
        name: 'error_sequence',
        type: 'mixed',
        data_points: [
          100,
          { type: 'not_found' },
          { type: 'not_found' },
          "NaN",
          "NaN",
          null,
          null,
          undefined,
          undefined,
          200,
          300
        ]
      }]
    };
    const expected: RawMotionData = {
      frame_ids: [0, 16, 32, 48, 64, 80, 96, 112, 128, 144, 160],
      features: [{
        name: 'error_sequence',
        type: 'mixed',
        data_points: [
          100,
          100,
          100,
          100,
          100,
          100,
          100,
          100,
          100,
          200,
          300
        ]
      }]
    };
    this.errorSequenceRaw = raw.features[0];
    this.errorSequenceProcessed = MotionDataProcessor.process(raw, expected);
  }

  private generateStressTests() {
    this.highDensity = this.createSeries(1000,
      (i) => 100 + Math.sin(i / 20) * 50 + Math.random() * 10,
      (i) => 100 + Math.sin(i / 20) * 50
    );
  }

  private generateNaNComparisons() {
    this.nanPermutations = [
      {
        title: 'Actual: NaN vs Expected: Number',
        feature: 'nan_vs_num',
        borderClass: 'border-rose-500',
        data: Array.from({ length: 20 }, (_, i) => ({
          frameId: i * 16, label: i * 16,
          actualValue: i === 5 || i === 12 ? NaN : 50,
          expectedValue: 50
        }))
      },
      {
        title: 'Actual: Number vs Expected: NaN',
        feature: 'num_vs_nan',
        borderClass: 'border-red-600',
        data: Array.from({ length: 20 }, (_, i) => ({
          frameId: i * 16, label: i * 16,
          actualValue: 75,
          expectedValue: i === 8 || i === 15 ? NaN : 75
        }))
      },
      {
        title: 'Double NaN (Both Invalid)',
        feature: 'both_nan',
        borderClass: 'border-amber-500',
        data: Array.from({ length: 20 }, (_, i) => ({
          frameId: i * 16, label: i * 16,
          actualValue: i % 4 === 0 ? NaN : 30,
          expectedValue: i % 4 === 0 ? NaN : 30
        }))
      },
      {
        title: 'String "NaN" vs Numeric NaN',
        feature: 'string_vs_num_nan',
        borderClass: 'border-yellow-500',
        data: Array.from({ length: 20 }, (_, i) => ({
          frameId: i * 16, label: i * 16,
          actualValue: i % 5 === 0 ? "NaN" : 120,
          expectedValue: i % 5 === 0 ? NaN : 120
        }))
      }
    ];
  }

  private createSeries(len: number, actualFn: (i: number) => any, expectedFn: (i: number) => any): GraphDataPoint[] {
    return Array.from({ length: len }, (_, i) => ({
      frameId: i * 16, label: i * 16,
      actualValue: actualFn(i),
      expectedValue: expectedFn(i)
    }));
  }
}
