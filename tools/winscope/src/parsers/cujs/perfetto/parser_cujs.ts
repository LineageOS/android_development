/*
 * Copyright (C) 2025 The Android Open Source Project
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

import {NOT_IMPLEMENTED_ERROR} from '@common/errors';
import {convertSnakeToCamelCase} from '@common/string_helpers';
import {MakeTimestampStrategyType} from '@common/time/time';
import {ParserTimestampConverter} from '@common/time/timestamp_converter';
import {HierarchyTreeBuilderLog} from '@parsers/helpers/hierarchy_tree_builder_log';
import {PropertyTreeBuilderFromProto} from '@parsers/helpers/property_tree_builder_from_proto';
import {SetFormatters} from '@parsers/operations/set_formatters';
import {TransformToTimestamp} from '@parsers/operations/transform_to_timestamp';
import {AbstractParser} from '@parsers/perfetto/abstract_parser';
import {TraceFile} from '@trace_api/trace_file';
import {TraceGeometryData} from '@trace_api/trace_geometry_data';
import {TraceType} from '@trace_api/trace_type';
import {ColumnType} from '@trace_processor/query_result';
import {
  initializeTableIfNotExists,
  TraceProcessor,
} from '@trace_processor/trace_processor';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {PropertiesProviderBuilder} from '@tree_node/properties_provider_builder';

/**
 * A parser for CUJ traces.
 */
export class ParserCujs extends AbstractParser<HierarchyTreeNode> {
  static async createInstance(
    traceFile: TraceFile,
    traceProcessor: TraceProcessor,
    timestampConverter: ParserTimestampConverter,
    traceGeometryData: TraceGeometryData,
  ): Promise<Array<AbstractParser<HierarchyTreeNode>>> {
    return [
      new ParserCujs(
        traceFile,
        traceProcessor,
        timestampConverter,
        traceGeometryData,
      ),
    ];
  }

  override getTraceType(): TraceType {
    return TraceType.CUJS;
  }

  protected override async preProcessTrace() {
    const sql = `SELECT RUN_METRIC('android/jank/android_jank_cuj_init.sql');
    CREATE PERFETTO TABLE ${this.getTableName()} AS
      SELECT
        ROW_NUMBER() OVER (ORDER BY ts) - 1 AS id,
        cuj_id,
        upid,
        process_name,
        cuj_name,
        ts,
        dur,
        ts_end,
        state,
        layer_id,
        ui_thread,
        begin_vsync,
        end_vsync,
        cuj_slice_name
      FROM android_jank_cuj
    `;
    await initializeTableIfNotExists(
      this.traceProcessor,
      this.getTableName(),
      sql,
    );
  }

  override async getEntry(): Promise<HierarchyTreeNode> {
    throw NOT_IMPLEMENTED_ERROR;
  }

  override async getAllEntries(): Promise<HierarchyTreeNode[]> {
    const sql = `
      SELECT
        cuj.cuj_id,
        cuj.upid,
        process.pid,
        cuj.process_name,
        cuj.cuj_slice_name,
        cuj.layer_id,
        ui_thread.tid AS ui_thread_tid,
        cuj.begin_vsync,
        cuj.end_vsync,
        cuj.state AS status,
        CASE
          WHEN cuj.cuj_name LIKE '%::%' THEN SUBSTR(cuj.cuj_name, 1, INSTR(cuj.cuj_name, '::') - 1)
          WHEN cuj.cuj_name LIKE '%:%' THEN SUBSTR(cuj.cuj_name, 1, INSTR(cuj.cuj_name, ':') - 1)
          ELSE cuj.cuj_name
        END AS cuj_type,
        cuj.ts,
        cuj.dur,
        cuj.ts_end AS end_timestamp,
        CASE
          WHEN cuj.cuj_name LIKE '%::%' THEN SUBSTR(cuj.cuj_name, INSTR(cuj.cuj_name, '::') + 2)
          WHEN cuj.cuj_name LIKE '%:%' THEN SUBSTR(cuj.cuj_name, INSTR(cuj.cuj_name, ':') + 1)
          ELSE NULL
        END AS cuj_tag,
        EXISTS (
          SELECT 1
          FROM slice AS cuj_state_marker
          JOIN track marker_track ON marker_track.id = cuj_state_marker.track_id
          WHERE
            cuj_state_marker.ts >= cuj.ts AND cuj_state_marker.ts + cuj_state_marker.dur <= cuj.ts + cuj.dur
            AND process.upid = cuj.upid
            AND (
              cuj_state_marker.name GLOB (cuj.cuj_slice_name || '#FT#cancel*')
              OR
              (marker_track.name = cuj.cuj_slice_name AND cuj_state_marker.name GLOB 'FT#cancel*')
            )
        ) AS canceled,
        cm.total_frames,
        cm.missed_frames,
        cm.missed_app_frames,
        cm.missed_sf_frames,
        cm.missed_frames_max_successive,
        cm.sf_callback_missed_frames,
        cm.hwui_callback_missed_frames,
        cm.frame_dur_max
      FROM ${this.getTableName()} AS cuj
      LEFT JOIN process ON cuj.upid = process.upid
      LEFT JOIN thread AS ui_thread ON cuj.ui_thread = ui_thread.id
      LEFT JOIN android_jank_cuj_counter_metrics AS cm ON cuj.cuj_id = cm.cuj_id;`;

    return this.makeHierarchyTrees(sql);
  }

  override getTableName(): string {
    return 'android_jank_cuj_with_index';
  }

  private async makeHierarchyTrees(sql: string): Promise<HierarchyTreeNode[]> {
    const queryResult = await this.traceProcessor.query(sql);

    const trees: HierarchyTreeNode[] = [];
    const columns = [
      'cuj_type',
      'cuj_tag',
      'cuj_slice_name',
      'cuj_id',
      'ts',
      'end_timestamp',
      'dur',
      'status',
      'canceled',
      'process_name',
      'pid',
      'layer_id',
      'ui_thread_tid',
      'begin_vsync',
      'end_vsync',
      'total_frames',
      'missed_frames',
      'missed_app_frames',
      'missed_sf_frames',
      'missed_frames_max_successive',
      'sf_callback_missed_frames',
      'hwui_callback_missed_frames',
      'frame_dur_max',
    ];

    for (const it = queryResult.iter({}); it.valid(); it.next()) {
      const data: Record<string, ColumnType | boolean> = {};
      for (const col of columns) {
        const val = it.get(col) ?? undefined;
        if (val !== undefined) {
          data[convertSnakeToCamelCase(col)] =
            col === 'canceled' ? Boolean(val) : val;
        }
      }

      const properties = new PropertyTreeBuilderFromProto()
        .setData(data)
        .setRootId('CujTrace')
        .setRootName('cuj')
        .build();

      const strategy: MakeTimestampStrategyType = (valueNs: bigint) => {
        return this.timestampConverter.makeTimestampFromBootTimeNs(valueNs);
      };

      const provider = new PropertiesProviderBuilder()
        .setEagerProperties(properties)
        .setEagerOperations([
          new TransformToTimestamp(['ts', 'endTimestamp'], strategy),
          new SetFormatters(),
        ])
        .build();

      const tree = new HierarchyTreeBuilderLog()
        .setRoot(provider)
        .setChildren([])
        .build();

      trees.push(tree);
    }
    return trees;
  }
}
