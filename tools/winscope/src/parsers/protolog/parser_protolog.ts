/*
 * Copyright (C) 2024 The Android Open Source Project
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

import {MakeTimestampStrategyType} from '@common/time/time';
import {ParserTimestampConverter} from '@common/time/timestamp_converter';
import {HierarchyTreeBuilderLog} from '@parsers/helpers/hierarchy_tree_builder_log';
import {PropertyTreeBuilderFromQueryRow} from '@parsers/helpers/property_tree_builder_from_query_row';
import {SetFormatters} from '@parsers/operations/set_formatters';
import {TransformToTimestamp} from '@parsers/operations/transform_to_timestamp';
import {AbstractParser} from '@parsers/perfetto/abstract_parser';
import {ProtologColumnType} from '@trace/protolog/protolog_column_type';
import {TraceFile} from '@trace_api/trace_file';
import {TraceGeometryData} from '@trace_api/trace_geometry_data';
import {TraceType} from '@trace_api/trace_type';
import {TraceProcessor} from '@trace_processor/trace_processor';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {PropertiesProviderBuilder} from '@tree_node/properties_provider_builder';

/**
 * A parser for ProtoLog traces.
 */
export class ParserProtolog extends AbstractParser<HierarchyTreeNode> {
  static async createInstance(
    traceFile: TraceFile,
    traceProcessor: TraceProcessor,
    timestampConverter: ParserTimestampConverter,
    traceGeometryData: TraceGeometryData,
  ): Promise<Array<AbstractParser<HierarchyTreeNode>>> {
    return [
      new ParserProtolog(
        traceFile,
        traceProcessor,
        timestampConverter,
        traceGeometryData,
      ),
    ];
  }

  override getTraceType(): TraceType {
    return TraceType.PROTO_LOG;
  }

  override async getEntry(index: number): Promise<HierarchyTreeNode> {
    const sql = `SELECT
        ${ProtologColumnType.COLUMNS.map((col) => col.name).join(', ')}
      FROM
        ${this.getTableName()} AS tbl
      WHERE tbl.id = ${this.entryIndexToRowIdMap[index]};`;

    return this.makeHierarchyTrees(sql).then((trees) => trees[0]);
  }

  override async getAllEntries(): Promise<HierarchyTreeNode[]> {
    const sql = `SELECT
        ${ProtologColumnType.COLUMNS.map((col) => col.name).join(', ')}
      FROM
        ${this.getTableName()} AS tbl
      ORDER BY tbl.id`;

    return this.makeHierarchyTrees(sql);
  }

  override getTableName(): string {
    return 'protolog';
  }

  private async makeHierarchyTrees(sql: string): Promise<HierarchyTreeNode[]> {
    const queryResult = await this.traceProcessor.query(sql);

    const trees: HierarchyTreeNode[] = [];

    for (const it = queryResult.iter({}); it.valid(); it.next()) {
      const properties = new PropertyTreeBuilderFromQueryRow()
        .setData(it)
        .setColumns(['ts', 'tag', 'level', 'location', 'message'])
        .setRootId('ProtoLogTrace')
        .setRootName('entry')
        .build();

      const strategy: MakeTimestampStrategyType = (valueNs: bigint) => {
        return this.timestampConverter.makeTimestampFromBootTimeNs(valueNs);
      };

      const provider = new PropertiesProviderBuilder()
        .setEagerProperties(properties)
        .setEagerOperations([
          new TransformToTimestamp(['ts'], strategy),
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
