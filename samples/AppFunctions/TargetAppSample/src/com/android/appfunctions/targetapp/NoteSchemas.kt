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

package com.android.appfunctions.targetapp

import androidx.appfunctions.AppFunctionContext
import androidx.appfunctions.AppFunctionSchemaDefinition
import androidx.appfunctions.AppFunctionSerializable
import java.util.Objects

const val NOTE_CATEGORY = "note"

/** Creates a note. */
@AppFunctionSchemaDefinition(
  name = "createNote",
  version = 1,
  category = NOTE_CATEGORY,
)
interface CreateNote {
  /**
   * Creates a note using the provided params.
   *
   * @param createNoteParams the request containing the required params to create the note
   */
  suspend fun createNote(
    createNoteParams: CreateNoteParams,
  ): CreateNoteResponse
}

/** Represents the request that is passed in to create a note. */
@AppFunctionSerializable(isDescribedByKDoc = true)
data class CreateNoteParams(
  /** The title of the note. */
  val title: String,
  /** The content of the note. */
  val content: String,
)
/** Represents the response of creating a note. */
@AppFunctionSerializable(isDescribedByKDoc = true)
data class CreateNoteResponse(
  /** Whether the note was successfully created. */
  val isSuccessful: Boolean,
  /** The ID of the newly created note. */
  val noteId: String?,
)
